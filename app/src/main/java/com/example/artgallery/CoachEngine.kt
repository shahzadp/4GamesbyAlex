package com.example.artgallery

import android.app.ActivityManager
import android.content.Context
import android.util.Log
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.File
import java.io.InputStreamReader
import java.io.OutputStreamWriter

/**
 * One Stockfish process, spoken to over UCI.
 *
 * The engine is the Android build of Stockfish, packaged as
 * `libstockfish.so` so Android extracts it into the app's native library
 * directory - the one place an app may execute a binary from. It is a real
 * process rather than a WebAssembly worker, so it keeps searching while the
 * WebView is frozen or the screen is off.
 */
class CoachEngine(private val context: Context) {

    data class Result(
        val bestMove: String,
        val score: Int,
        val mate: Boolean,
        val depth: Int,
        val pv: List<String>
    )

    private var process: Process? = null
    private var input: BufferedWriter? = null
    private var output: BufferedReader? = null

    fun start(preferDotProd: Boolean = true): Boolean {
        val dir = File(context.applicationInfo.nativeLibraryDir)
        if (preferDotProd && supportsDotProd()) {
            val fast = File(dir, "libstockfish_dotprod.so")
            // A CPU may advertise dotprod in /proc/cpuinfo yet fault on sdot,
            // or on big.LITTLE chips only some cores may support it. Verify
            // with a real depth-1 NNUE search before accepting the fast binary.
            if (fast.canExecute() && startWith(fast)) return true
        }
        return startWith(File(dir, BINARY_NAME))
    }

    private fun startWith(binary: File): Boolean {
        if (!binary.canExecute()) return false

        val started = runCatching {
            ProcessBuilder(binary.absolutePath).redirectErrorStream(true).start()
        }.getOrNull() ?: return false

        process = started
        input = BufferedWriter(OutputStreamWriter(started.outputStream))
        output = BufferedReader(InputStreamReader(started.inputStream))

        send("uci")
        if (!waitFor("uciok")) return fail()
        // One thread per process: with up to eight engines each core runs an
        // independent search with no thread synchronisation overhead.
        send("setoption name Threads value 1")
        // Cap per-engine hash so eight processes together never exceed ~512 MB
        // of native memory on budget phones.
        val memInfo = ActivityManager.MemoryInfo()
        runCatching {
            (context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager)?.getMemoryInfo(memInfo)
        }
        val totalGb = memInfo.totalMem / (1024.0 * 1024.0 * 1024.0)
        val hashMb = when {
            totalGb >= 6.0 -> 64
            totalGb >= 4.0 -> 32
            else -> 16
        }
        send("setoption name Hash value $hashMb")
        send("setoption name Move Overhead value 0")
        send("setoption name MultiPV value 1")
        send("setoption name Ponder value false")
        send("isready")
        if (!waitFor("readyok")) return fail()
        // The UCI handshake alone does not run NNUE inference, so a dotprod
        // binary on a CPU that merely advertises the feature could pass it
        // and then fault on the first real position. One depth-1 search proves
        // the kernel actually works on this chip before we accept it.
        if (search(START_FEN, 1) == null) return fail()
        Log.i("CoachEngine", "started ${binary.name} (hash ${hashMb}MB)")
        return true
    }

    /** Searches one position. Returns null when the process died. */
    fun search(fen: String, depth: Int): Result? {
        // No "ucinewgame": keeping the transposition table between positions
        // lets consecutive plies and repeated openings reuse earlier work.
        if (!send("position fen $fen")) return null
        if (!send("go depth $depth")) return null

        var score = 0
        var mate = false
        var reached = 0
        var pv: List<String> = emptyList()
        val reader = output ?: return null
        while (true) {
            val line = runCatching { reader.readLine() }.getOrNull() ?: return null
            if (line.startsWith("info ")) {
                val d = intAfter(line, " depth ")
                if (d != null) reached = d
                if (!line.contains("lowerbound") && !line.contains("upperbound")) {
                    val scoreAt = line.indexOf(" score ")
                    if (scoreAt >= 0) {
                        val rest = line.substring(scoreAt + 7)
                        if (rest.startsWith("cp ")) {
                            mate = false
                            intAfter(rest, "cp ")?.let { score = it }
                        } else if (rest.startsWith("mate ")) {
                            mate = true
                            intAfter(rest, "mate ")?.let { score = it }
                        }
                    }
                }
                val pvAt = line.indexOf(" pv ")
                if (pvAt >= 0) pv = line.substring(pvAt + 4).trim().split(' ')
            } else if (line.startsWith("bestmove")) {
                val best = bestMove(line) ?: return null
                return Result(best, score, mate, reached, pv)
            }
        }
    }

    fun alive(): Boolean = runCatching { process?.isAlive == true }.getOrDefault(false)

    fun stop() {
        runCatching {
            input?.write("quit\n")
            input?.flush()
        }
        runCatching { process?.destroy() }
        process = null
        input = null
        output = null
    }

    private fun send(command: String): Boolean {
        val writer = input ?: return false
        return runCatching {
            writer.write(command)
            writer.write("\n")
            writer.flush()
            true
        }.getOrDefault(false)
    }

    private fun waitFor(token: String): Boolean {
        val reader = output ?: return false
        while (true) {
            val line = runCatching { reader.readLine() }.getOrNull() ?: return false
            if (line.trim() == token) return true
        }
    }

    private fun fail(): Boolean {
        stop()
        return false
    }

    // ARMv8.2-A int8 dot product (sdot) roughly doubles NNUE matmul
    // throughput. Budget chips like the Unisoc T7280 vary in whether they
    // expose it, so detect it at runtime and keep a plain-NEON fallback.
    private fun supportsDotProd(): Boolean = runCatching {
        File("/proc/cpuinfo").useLines { lines ->
            lines.any { line ->
                line.startsWith("Features") &&
                    (line.contains("dotprod") || line.contains("asimddp"))
            }
        }
    }.getOrDefault(false)

    private companion object {
        const val BINARY_NAME = "libstockfish.so"
        const val START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"

        // Plain index parsing beats regex on the ~30 info lines Stockfish
        // emits for every one of tens of thousands of positions.
        fun intAfter(line: String, token: String): Int? {
            val at = line.indexOf(token)
            if (at < 0) return null
            val start = at + token.length
            var end = start
            if (end < line.length && line[end] == '-') end++
            while (end < line.length && line[end] in '0'..'9') end++
            return if (end == start || (end == start + 1 && line[start] == '-')) null
            else line.substring(start, end).toIntOrNull()
        }

        fun bestMove(line: String): String? {
            val at = line.indexOf(' ')
            if (at < 0) return null
            val start = at + 1
            val end = line.indexOf(' ', start)
            return line.substring(start, if (end < 0) line.length else end).ifEmpty { null }
        }
    }
}
