package com.example.artgallery

import android.content.Context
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

    fun start(): Boolean {
        val binary = File(context.applicationInfo.nativeLibraryDir, BINARY_NAME)
        if (!binary.canExecute()) return false

        val started = runCatching {
            ProcessBuilder(binary.absolutePath).redirectErrorStream(true).start()
        }.getOrNull() ?: return false

        process = started
        input = BufferedWriter(OutputStreamWriter(started.outputStream))
        output = BufferedReader(InputStreamReader(started.inputStream))

        send("uci")
        if (!waitFor("uciok")) return fail()
        send("setoption name Threads value 1")
        send("setoption name Hash value $HASH_MB")
        send("isready")
        if (!waitFor("readyok")) return fail()
        return true
    }

    /** Searches one position. Returns null when the process died. */
    fun search(fen: String, depth: Int): Result? {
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
                val depthMatch = DEPTH.find(line)
                if (depthMatch != null) reached = depthMatch.groupValues[1].toInt()
                if (!line.contains("lowerbound") && !line.contains("upperbound")) {
                    val scoreMatch = SCORE.find(line)
                    if (scoreMatch != null) {
                        mate = scoreMatch.groupValues[1] == "mate"
                        score = scoreMatch.groupValues[2].toInt()
                    }
                }
                val pvMatch = PV.find(line)
                if (pvMatch != null) pv = pvMatch.groupValues[1].trim().split(WHITESPACE)
            } else if (line.startsWith("bestmove")) {
                val best = line.split(' ').getOrNull(1) ?: return null
                return Result(best, score, mate, reached, pv)
            }
        }
    }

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

    private companion object {
        const val BINARY_NAME = "libstockfish.so"
        const val HASH_MB = 32
        val DEPTH = Regex("\\bdepth (\\d+)")
        val SCORE = Regex("\\bscore (cp|mate) (-?\\d+)")
        val PV = Regex("\\bpv (.+)$")
        val WHITESPACE = Regex("\\s+")
    }
}
