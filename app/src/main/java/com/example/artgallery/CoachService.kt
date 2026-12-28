package com.example.artgallery

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import org.json.JSONObject
import java.io.BufferedWriter
import java.io.File
import java.lang.ref.WeakReference
import java.util.Collections
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Keeps a long Stockfish analysis alive while the WebView is not visible.
 *
 * The analysis itself still runs in the game page's JavaScript. This service
 * exists for the parts Android controls: the process is kept out of the
 * background-kill list, the CPU keeps running with the screen off, and the
 * progress is visible in an ongoing notification. The page starts it when the
 * analysis starts and stops it when the analysis ends or the activity is
 * destroyed.
 *
 * The same keep-alive pattern as Edit by Alex's VideoExportService is used
 * here: every few seconds the foreground state and the wake lock are asserted
 * again. Some phones silently take the foreground state away from an app in
 * the background, and without the re-assertion the engine stops with it.
 *
 * The truly reliable part of that project is that the export itself runs in
 * the service. Here the compute still lives in the WebView, which is why this
 * service also holds a wake lock, a silent audio keep-alive and the renderer
 * priority set by the activity.
 *
 * Foreground service types: on Android 14+ this is a `specialUse` service,
 * because analysing games is neither media playback nor a data transfer, and
 * `dataSync` has a six-hour limit per day on Android 15. Below Android 14
 * `specialUse` does not exist, so the manifest also declares `dataSync` and
 * the older type is requested there.
 */
class CoachService : Service() {

    private var wakeLock: PowerManager.WakeLock? = null
    private var keepAliveAudio: MediaPlayer? = null
    private var active = false
    @Volatile private var lastText = "Analyzing your games…"
    private val handler = Handler(Looper.getMainLooper())

    // --- Native engine job -------------------------------------------------
    // The engine runs here, in the service process, not in the WebView. A
    // frozen renderer therefore cannot stop the analysis: it keeps searching,
    // writes each result to a file, and the page collects them when it runs
    // again.
    @Volatile private var engineRunning = false
    @Volatile private var engineStop = false
    @Volatile private var engineFailed = false
    @Volatile private var engineDone = 0
    @Volatile private var engineError = ""
    @Volatile private var engineTotal = 0
    @Volatile private var pass1Total = 0
    @Volatile private var pass2Total = 0
    @Volatile private var engineDepth = 0
    private var engineStartedAt = 0L
    private var engineResults: BufferedWriter? = null
    private val engineLock = Any()
    private val enginePool = Collections.synchronizedList(mutableListOf<CoachEngine>())
    private var engineExecutor: java.util.concurrent.ExecutorService? = null
    // Latest search result per position key, for the pass-2 selection.
    private val scores = java.util.concurrent.ConcurrentHashMap<String, CoachEngine.Result>()

    private class Position(val fen: String, var depth: Int)
    // Contiguous batches keep related plies on one engine for transposition
    // table reuse, while the shared queue balances work across all cores.
    private class EngineTask(val keys: List<String>, val depth: Int = 0)

    /** Re-asserts the foreground state and the wake lock while a run is active. */
    private val keepAlive = object : Runnable {
        override fun run() {
            if (!active) return
            runCatching { goForeground() }
            runCatching { acquireWakeLock() }
            runCatching { startKeepAliveAudio() }

            // The page sends a heartbeat while it is alive. If it stops, the
            // WebView renderer has been frozen even though this service is
            // still running, so reload it and let the page resume from its
            // saved analysis.
            val now = SystemClock.elapsedRealtime()
            if (heartbeatAt == 0L) heartbeatAt = now
            // Only reload a frozen WebView when there is an engine job to
            // resume. Otherwise a backgrounded app gets needlessly reloaded
            // after three minutes, causing a multi-second stall on return.
            if (!activityVisible && engineRunning && now - heartbeatAt > STALL_TIMEOUT_MS) {
                recover()
            }

            handler.postDelayed(this, KEEP_ALIVE_INTERVAL_MS)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_ENGINE_START -> {
                active = true
                goForeground()
                acquireWakeLock()
                startKeepAliveAudio()
                handler.removeCallbacks(keepAlive)
                handler.post(keepAlive)
                // If a Resume arrives while the previous job is winding down,
                // wait briefly for it to finish rather than dropping the job.
                intent.getStringExtra(EXTRA_JOB_FILE)?.let { startWhenFree(File(it)) }
                return START_NOT_STICKY
            }
            ACTION_ENGINE_STOP -> {
                stopEngineJob()
                return START_NOT_STICKY
            }
            ACTION_STOP -> {
                active = false
                stopEngineJob()
                handler.removeCallbacks(keepAlive)
                stopKeepAliveAudio()
                ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_UPDATE -> {
                val text = intent.getStringExtra(EXTRA_TEXT).orEmpty()
                if (text.isNotBlank()) {
                    lastText = text
                    runCatching {
                        (getSystemService(NOTIFICATION_SERVICE) as NotificationManager)
                            .notify(NOTIFICATION_ID, buildNotification(text))
                    }
                }
                return START_NOT_STICKY
            }
            else -> {
                active = true
                lastText = intent?.getStringExtra(EXTRA_TEXT).orEmpty().ifBlank { "Analyzing your games…" }
                noteHeartbeat()
                goForeground()
                acquireWakeLock()
                startKeepAliveAudio()
                handler.removeCallbacks(keepAlive)
                handler.post(keepAlive)
            }
        }
        // Not sticky on purpose: the analysis lives in the WebView, so a
        // restarted service would only show a notification for work that no
        // longer exists.
        return START_NOT_STICKY
    }

    private fun goForeground() {
        val notification = buildNotification(lastText)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val type = if (Build.VERSION.SDK_INT >= 34) {
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            } else {
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            }
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun buildNotification(text: String): Notification {
        ensureChannel()

        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, GameWebViewActivity::class.java)
                .putExtra(GameCatalog.EXTRA_GAME_ID, "chess"),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_popup_sync)
            .setContentTitle("Analyzing your games")
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(false)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Game analysis", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Stockfish analysis of your chess games"
                setShowBadge(false)
            }
        )
    }

    /**
     * A partial wake lock keeps the CPU running with the screen off. It has a
     * long timeout rather than none, and the keep-alive acquires it again when
     * it expires or the system drops it.
     */
    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        wakeLock?.let { runCatching { it.release() } }
        val power = getSystemService(POWER_SERVICE) as PowerManager
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "4GamesbyAlex:coach").apply {
            setReferenceCounted(false)
            runCatching { acquire(WAKE_LOCK_TIMEOUT_MS) }
        }
    }

    /**
     * Plays a one-second silent clip on a loop while the analysis runs.
     *
     * A process that is playing audio is treated as active by the system and
     * by aggressive OEM power managers, which otherwise freeze background
     * work even when it holds a foreground service and a wake lock. The clip
     * is silence and the volume is zero, so nothing is heard.
     */
    private fun startKeepAliveAudio() {
        if (keepAliveAudio?.isPlaying == true) return
        keepAliveAudio?.let { runCatching { it.release() } }
        keepAliveAudio = MediaPlayer.create(this, R.raw.silence)?.apply {
            isLooping = true
            setVolume(0f, 0f)
            runCatching { start() }
        }
    }

    private fun stopKeepAliveAudio() {
        keepAliveAudio?.let {
            runCatching { if (it.isPlaying) it.stop() }
            runCatching { it.release() }
        }
        keepAliveAudio = null
    }

    /**
     * Reloads the page after the WebView stopped sending heartbeats.
     *
     * The page keeps its imported games and evaluations in IndexedDB, so a
     * reload loses at most the last few seconds of searches. The pending flag
     * tells the fresh page to pick the run up again by itself.
     */
    private fun recover() {
        // A native engine job is not stalled just because the page is: it runs
        // in this process. Leave the WebView alone until the job is done.
        if (engineRunning) {
            heartbeatAt = SystemClock.elapsedRealtime()
            return
        }
        val activity = activityRef?.get() ?: return
        if (activity.isFinishing || activity.isDestroyed) return
        getSharedPreferences(PREFS, MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_RESUME_PENDING, true)
            .apply()
        heartbeatAt = SystemClock.elapsedRealtime()
        activity.runOnUiThread {
            runCatching { activity.reloadForCoach() }
        }
    }

    private fun engineDir(): File = File(filesDir, "coach").apply { mkdirs() }
    private fun startWhenFree(job: File, tries: Int = 0) {
        if (!engineRunning) {
            startEngineJob(job)
        } else if (tries < 40) {
            handler.postDelayed({ startWhenFree(job, tries + 1) }, 250)
        }
    }

    private fun engineResultsFile(): File = File(engineDir(), "results.jsonl")
    private fun engineStatusFile(): File = File(engineDir(), "status.json")

    /**
     * Runs a batch of positions through the native engine.
     *
     * The job file is written by the page: { depth, workers, positions:
     * [{key, fen}] }. Every finished search is appended to results.jsonl at
     * once, so a page that is frozen - or even killed - loses nothing that was
     * already computed. status.json is the small progress record the page
     * polls. Nothing here depends on the WebView being alive.
     */
    /**
     * Runs a two-pass analysis of a game batch with the native engine.
     *
     * The job file is written by the page:
     *   { depth1, depth2, dropThreshold, workers,
     *     positions: [{key, fen, depth, score, mate, bestUci}],
     *     moves:     [{beforeKey, afterKey, uci}] }
     *
     * The position fields are what the page already knows, so a position
     * analysed before is not searched again. Pass 1 searches everything below
     * depth1; a move whose quick result looks doubtful puts both of its
     * positions into pass 2 at depth2. Both passes run here, so a frozen page
     * cannot stop the run between them - which was exactly the remaining stall.
     *
     * Every finished search is appended to results.jsonl at once, and
     * status.json is the small progress record the page polls.
     */
    private fun startEngineJob(file: File) {
        if (engineRunning) return
        val job = runCatching { JSONObject(file.readText()) }.getOrNull() ?: return
        val positionArray = job.optJSONArray("positions") ?: return
        val moveArray = job.optJSONArray("moves") ?: org.json.JSONArray()

        val depth1 = job.optInt("depth1", 12)
        val depth2 = job.optInt("depth2", depth1)
        val threshold = job.optInt("dropThreshold", 5)
        val workers = job.optInt("workers", 2).coerceIn(1, MAX_ENGINE_WORKERS)

        if (!runCatching { engineResultsFile().writeText("") }.isSuccess) return
        engineResults = runCatching { engineResultsFile().bufferedWriter() }.getOrNull() ?: return

        // Insertion order matters: JS submits each game's positions in move
        // order, so LinkedHashMap keeps consecutive plies adjacent for TT reuse.
        val positions = LinkedHashMap<String, Position>()
        scores.clear()
        for (i in 0 until positionArray.length()) {
            val entry = positionArray.optJSONObject(i) ?: continue
            val key = entry.optString("key")
            val fen = entry.optString("fen")
            if (key.isEmpty() || fen.isEmpty()) continue
            positions[key] = Position(fen, entry.optInt("depth", 0))
            if (entry.has("score")) {
                scores[key] = CoachEngine.Result(
                    entry.optString("bestUci"),
                    entry.optInt("score"),
                    entry.optBoolean("mate"),
                    entry.optInt("depth", 0),
                    emptyList()
                )
            }
        }

        engineDone = 0
        engineDepth = depth1
        engineTotal = positions.count { it.value.depth < depth1 }
        pass1Total = engineTotal
        pass2Total = 0
        engineStartedAt = System.currentTimeMillis()
        engineStop = false
        engineFailed = false
        engineRunning = true
        writeEngineStatus(true, "first")
        lastText = "Analyzing your games · first look · 0 / $engineTotal"

        // Simple per-job executor: every chunk gets a fresh fixed pool that is
        // always shut down in finally, so a thread can never be left hanging
        // between chunks or after a Resume.
        val orderedKeys = positions.keys.toList()
        val queue = LinkedBlockingQueue<EngineTask>()
        val remaining = AtomicInteger(0)

        fun enqueue(keys: List<String>, depth: Int) {
            var i = 0
            while (i < keys.size) {
                val end = minOf(keys.size, i + BATCH_SIZE)
                queue.add(EngineTask(keys.subList(i, end), depth))
                remaining.incrementAndGet()
                i = end
            }
        }

        val executor = Executors.newFixedThreadPool(workers)
        engineExecutor = executor
        repeat(workers) {
            executor.execute {
                val engine = CoachEngine(this)
                if (!engine.start()) {
                    engineFailed = true
                    engineError = "Native Stockfish could not start on this device"
                    // Drain queued batches so the orchestrator cannot hang.
                    while (true) {
                        val task = runCatching { queue.take() }.getOrNull() ?: break
                        if (task.keys.isEmpty()) break
                        remaining.decrementAndGet()
                    }
                    return@execute
                }
                enginePool.add(engine)
                try {
                    while (true) {
                        val task = runCatching { queue.take() }.getOrNull() ?: break
                        if (task.keys.isEmpty()) break
                        try {
                            for (key in task.keys) {
                                if (engineStop) break
                                val position = positions[key] ?: continue
                                var result = engine.search(position.fen, task.depth)
                                if (result == null) {
                                    // A dotprod process can die if scheduled on a
                                    // core without sdot; retry on plain NEON.
                                    engine.stop()
                                    if (engine.start(preferDotProd = false)) {
                                        result = engine.search(position.fen, task.depth)
                                    }
                                }
                                if (result != null) {
                                    runCatching { storeEngineResult(key, task.depth, result, position) }
                                } else {
                                    engineFailed = true
                                    engineError = "Stockfish process died during a search"
                                    engineStop = true
                                    break
                                }
                            }
                        } finally {
                            // Always release the batch, even on an exception.
                            remaining.decrementAndGet()
                        }
                    }
                } finally {
                    enginePool.remove(engine)
                    engine.stop()
                }
            }
        }

        Thread {
            try {
                enqueue(orderedKeys.filter { (positions[it]?.depth ?: 0) < depth1 }, depth1)
                waitForTasks(remaining)
                if (!engineStop) {
                    val flagged = flaggedKeys(moveArray, threshold)
                    val secondPass = flagged.filter { (positions[it]?.depth ?: 0) < depth2 }
                    synchronized(engineLock) {
                        pass2Total = secondPass.size
                        engineTotal += secondPass.size
                        engineDepth = depth2
                    }
                    writeEngineStatus(true, "second")
                    enqueue(secondPass, depth2)
                    waitForTasks(remaining)
                }
            } finally {
                repeat(workers) { queue.add(EngineTask(emptyList())) }
                executor.shutdown()
                while (!runCatching { executor.awaitTermination(2, TimeUnit.SECONDS) }.getOrDefault(true)) {
                    // wait for every engine thread to exit
                }
                engineExecutor = null
                finishEngineJob()
            }
        }.start()
    }

    private fun waitForTasks(remaining: AtomicInteger) {
        val deadline = SystemClock.elapsedRealtime() + 15 * 60 * 1000L
        while (remaining.get() > 0 && !engineStop) {
            if (SystemClock.elapsedRealtime() > deadline) {
                engineFailed = true
                engineError = "Analysis timed out; tap Resume to continue"
                engineStop = true
                break
            }
            runCatching { Thread.sleep(200) }
        }
    }

    private fun storeEngineResult(key: String, depth: Int, result: CoachEngine.Result, position: Position) {
        scores[key] = result
        position.depth = maxOf(position.depth, depth)
        writeEngineResult(key, result)
    }

    // The same doubtful-move rule the page uses: a move is worth a second
    // look when it lost at least the threshold in win chance. "Not the top
    // move" alone would send most of the game through the deep pass.
    private fun flaggedKeys(moves: org.json.JSONArray, threshold: Int): Set<String> {
        // LinkedHashSet keeps move order so pass-2 batches stay contiguous for
        // transposition-table reuse.
        val flagged = LinkedHashSet<String>()
        for (i in 0 until moves.length()) {
            val move = moves.optJSONObject(i) ?: continue
            val beforeKey = move.optString("beforeKey")
            val afterKey = move.optString("afterKey")
            val before = scores[beforeKey] ?: continue
            val after = scores[afterKey] ?: continue
            val drop = winPercent(before) - (100 - winPercent(after))
            if (drop >= threshold) {
                flagged.add(beforeKey)
                flagged.add(afterKey)
            }
        }
        return flagged
    }

    private fun winPercent(result: CoachEngine.Result): Double {
        if (result.mate) return if (result.score > 0) 100.0 else 0.0
        val cp = result.score.coerceIn(-2000, 2000)
        return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
    }

    private fun writeEngineResult(key: String, result: CoachEngine.Result) {
        synchronized(engineLock) {
            val line = JSONObject()
                .put("key", key)
                .put("depth", result.depth)
                .put("score", result.score)
                .put("mate", result.mate)
                .put("bestUci", result.bestMove)
                .put("pv", org.json.JSONArray(result.pv))
                .toString()
            runCatching {
                engineResults?.apply {
                    // One append with its newline keeps each result atomic for
                    // the page's byte-offset reader.
                    append(line).append('\n')
                    flush()
                }
            }
            engineDone++
            if (engineDone % 5 == 0) writeEngineStatus(true)
            if (engineDone % 4 == 0) {
                lastText = "Analyzing your games · $engineDone / $engineTotal positions"
            }
        }
    }

    private fun writeEngineStatus(running: Boolean, phase: String = "") {
        val json = JSONObject()
            .put("running", running)
            .put("done", engineDone)
            .put("total", engineTotal)
            .put("pass1Total", pass1Total)
            .put("pass2Total", pass2Total)
            .put("depth", engineDepth)
            .put("phase", phase)
            .put("failed", engineFailed)
            .put("error", engineError)
            .put("updatedAt", System.currentTimeMillis())
        runCatching { engineStatusFile().writeText(json.toString()) }
    }

    private fun stopEngineJob() {
        engineStop = true
        val engines = synchronized(enginePool) { enginePool.toList() }
        for (engine in engines) runCatching { engine.stop() }
        enginePool.clear()
    }

    private fun finishEngineJob() {
        synchronized(engineLock) {
            if (!engineRunning) return
            engineRunning = false
            runCatching {
                engineResults?.flush()
                engineResults?.close()
            }
            engineResults = null
            engineExecutor = null
            writeEngineStatus(false)
        }
        lastText = if (engineFailed && engineDone == 0) {
            "Stockfish could not start"
        } else {
            "Analysis finished · $engineDone / $engineTotal positions"
        }
        handler.post {
            runCatching { goForeground() }
            // The page normally stops the service itself. This is only the
            // safety net for a page that is still frozen: keep the process
            // protected for a while, then let the notification go.
            handler.postDelayed({
                if (!engineRunning) {
                    active = false
                    handler.removeCallbacks(keepAlive)
                    stopKeepAliveAudio()
                    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
                    stopSelf()
                }
            }, ENGINE_LINGER_MS)
        }
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Swiping the task away destroys the page, so the analysis is gone.
        active = false
        stopEngineJob()
        handler.removeCallbacks(keepAlive)
        stopKeepAliveAudio()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        active = false
        stopEngineJob()
        handler.removeCallbacks(keepAlive)
        stopKeepAliveAudio()
        wakeLock?.let { if (it.isHeld) runCatching { it.release() } }
        wakeLock = null
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "com.example.artgallery.coach.START"
        const val ACTION_UPDATE = "com.example.artgallery.coach.UPDATE"
        const val ACTION_STOP = "com.example.artgallery.coach.STOP"
        const val ACTION_ENGINE_START = "com.example.artgallery.coach.ENGINE_START"
        const val ACTION_ENGINE_STOP = "com.example.artgallery.coach.ENGINE_STOP"
        const val EXTRA_TEXT = "text"
        const val EXTRA_JOB_FILE = "job_file"

        const val DIR = "coach"
        const val RESULTS_FILE = "results.jsonl"
        const val STATUS_FILE = "status.json"
        const val JOB_FILE = "job.json"

        // One single-threaded Stockfish per core, up to 8 on big.LITTLE phones.
        const val MAX_ENGINE_WORKERS = 8
        private const val BATCH_SIZE = 64

        const val PREFS = "coach_prefs"
        const val KEY_RESUME_PENDING = "resume_pending"

        // The chess page, for the stall recovery. Weak so a finished activity
        // is never kept alive by the service.
        var activityRef: WeakReference<GameWebViewActivity>? = null

        // True while the activity is in front: a visible page is not reloaded
        // behind the player's back.
        @Volatile var activityVisible = false

        // Last heartbeat from the page, on the elapsed-realtime clock.
        @Volatile private var heartbeatAt = 0L

        fun noteHeartbeat() {
            heartbeatAt = SystemClock.elapsedRealtime()
        }

        private const val CHANNEL_ID = "game_analysis"
        private const val NOTIFICATION_ID = 4201
        private const val KEEP_ALIVE_INTERVAL_MS = 5_000L
        private const val WAKE_LOCK_TIMEOUT_MS = 12L * 60L * 60L * 1000L
        // Three missed heartbeats plus slack: long enough that a genuinely
        // slow Stockfish search is never mistaken for a frozen page.
        private const val STALL_TIMEOUT_MS = 3L * 60L * 1000L
        // How long the service stays protected after a job finishes, waiting
        // for the page to collect the results.
        private const val ENGINE_LINGER_MS = 10L * 60L * 1000L
    }
}
