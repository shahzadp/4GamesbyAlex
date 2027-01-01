package com.example.artgallery.pet

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

enum class PetZone { BARK, GIGGLE, BOOP, FLAP, WAG }

enum class PetMessageRole { USER, BOT, THINKING, NOTE, ERROR }

private val messageIdCounter = java.util.concurrent.atomic.AtomicLong(0)
data class PetMessage(
  val role: PetMessageRole,
  val text: String,
  val id: Long = messageIdCounter.incrementAndGet(),
)

data class PetTapResult(
  val reply: String,
  val zone: PetZone,
  val zoomies: Boolean,
  val pitch: Int,
  val speak: Boolean,
  val reaction: String,
)

data class PetCareResult(
  val reply: String,
  val bubble: String,
  val animation: String,
  val reaction: String? = null,
)

/**
 * Port of the care, touch, memory and chat state machine from setupVirtualPet().
 * Pure Kotlin + Android Context for preferences; no Compose dependency.
 */
class PetState(private val context: Context) {
  var onChange: (() -> Unit)? = null

  var language: String = PetServices.language(context)
    set(value) {
      field = if (value == "ur") "ur" else "en"
      PetServices.setLanguage(context, field)
      notifyChange()
    }
  val text: PetText get() = PetText.forLanguage(language)

  var care: PetPrefs.Care = PetPrefs.care(context)
    private set
  var memories: MutableList<PetPrefs.Memory> =
    mutableStateListOf<PetPrefs.Memory>().apply { addAll(PetPrefs.memories(context)) }
    private set

  // Snapshot-backed so the LazyColumn observes add/remove in place; a plain
  // mutableListOf only refreshed when the whole screen recomposed.
  val messages = mutableStateListOf<PetMessage>(PetMessage(PetMessageRole.BOT, text.greeting))
  var bubble: String? by mutableStateOf(null)
    private set
  var thinking: Boolean = false
    private set

  private var tapChain = 0
  private var lastPetTap = 0L
  private var lastTouchSpeech = 0L
  private var lastBubbleAt = 0L

  val level: Int get() = care.bond / 10 + 1
  val levelProgress: Int get() = care.bond % 10
  val moodText: String get() = when {
    care.energy < 22 -> text.moodTired
    care.fullness < 22 -> text.moodHungry
    care.joy < 28 -> text.moodPlayful
    else -> text.moodHappy
  }

  fun showBubble(message: String, now: Long = System.currentTimeMillis()) {
    bubble = message
    lastBubbleAt = now
    notifyChange()
  }

  fun clearBubbleIfExpired(now: Long = System.currentTimeMillis()): Boolean {
    if (bubble == null) return false
    if (now - lastBubbleAt < 1400) return false
    bubble = null
    notifyChange()
    return true
  }

  fun touch(zone: PetZone, relativeX: Float, now: Long = System.currentTimeMillis()): PetTapResult {
    tapChain = if (now - lastPetTap < 950) tapChain + 1 else 1
    lastPetTap = now
    val zoomies = tapChain >= 3
    var pitch = 520 + Math.round(relativeX.coerceIn(0f, 1f) * 120)

    if (zoomies) {
      tapChain = 0
      pitch = 740
      care.joy = PetPrefs.clampNeed(care.joy + 16)
      care.energy = PetPrefs.clampNeed(care.energy - 7)
      care.fullness = PetPrefs.clampNeed(care.fullness - 3)
      care.bond += 2
      appendMessage(text.playReply, PetMessageRole.BOT)
      showBubble("ZOOMIES TIME! PLAY!", now)
    } else {
      care.joy = PetPrefs.clampNeed(care.joy + 8)
      care.energy = PetPrefs.clampNeed(care.energy - 1)
      care.bond++
      val reply = when (zone) {
        PetZone.BARK -> "WOOF! WOOF!"
        PetZone.GIGGLE -> "hehehe! Haaa!"
        PetZone.BOOP -> "ACHOO! SNIFF!"
        PetZone.FLAP -> "FLAP FLAP!"
        PetZone.WAG -> "WAG WAG! TAIL!"
      }
      val bubbleText = DOG_REACTIONS[zone.name.lowercase()]?.first ?: "WOOF!"
      appendMessage(reply, PetMessageRole.BOT)
      showBubble(bubbleText, now)
    }

    PetPrefs.saveCare(context, care)
    val speak = zoomies || now - lastTouchSpeech > 1400
    if (speak) lastTouchSpeech = now
    notifyChange()
    return PetTapResult(
      reply = messages.last().text,
      zone = zone,
      zoomies = zoomies,
      pitch = pitch,
      speak = speak,
      reaction = zone.name.lowercase(),
    )
  }

  fun careAction(action: String, now: Long = System.currentTimeMillis()): PetCareResult {
    val result = when (action) {
      "feed" -> if (care.fullness >= 94) {
        PetCareResult("YUM! Tummy full! No more!", "FULL!", "pet")
      } else {
        care.fullness = PetPrefs.clampNeed(care.fullness + 26)
        care.joy = PetPrefs.clampNeed(care.joy + 5)
        care.bond++
        PetCareResult("WOOF! Yummy snack! Thank you!", "NOM NOM!", "feeding")
      }
      "play" -> if (care.energy < 20) {
        PetCareResult("I want to play, but rest first?", "REST?", "pet")
      } else {
        care.energy = PetPrefs.clampNeed(care.energy - 15)
        care.fullness = PetPrefs.clampNeed(care.fullness - 5)
        care.joy = PetPrefs.clampNeed(care.joy + 23)
        care.bond += 2
        PetCareResult("FETCH! Throw ball, play again!", "BALL!", "play")
      }
      else -> if (care.energy >= 96) {
        PetCareResult("I am ready! Ready to play!", "ENERGY!", "pet")
      } else {
        care.energy = PetPrefs.clampNeed(care.energy + 32)
        care.joy = PetPrefs.clampNeed(care.joy + 3)
        care.bond++
        PetCareResult("Sweet nap coming... zzz", "NAP!", "napping")
      }
    }
    PetPrefs.saveCare(context, care)
    appendMessage(result.reply, PetMessageRole.BOT)
    showBubble(result.bubble, now)
    notifyChange()
    return result
  }

  fun addMemory(raw: String): PetPrefs.Memory? {
    val clean = PetPrefs.clean(raw) ?: return null
    memories.find { it.text.equals(clean, ignoreCase = true) }?.let { return it }
    val entry = PetPrefs.Memory(id = PetPrefs.newId(), text = clean)
    memories.add(entry)
    PetPrefs.saveMemories(context, memories)
    notifyChange()
    return entry
  }

  fun updateMemory(id: String, raw: String) {
    val clean = PetPrefs.clean(raw)
    val memory = memories.find { it.id == id } ?: return
    if (clean == null) {
      deleteMemory(id)
      return
    }
    memories[memories.indexOf(memory)] = memory.copy(text = clean)
    PetPrefs.saveMemories(context, memories)
    notifyChange()
  }

  fun deleteMemory(id: String) {
    memories.removeAll { it.id == id }
    PetPrefs.saveMemories(context, memories)
    notifyChange()
  }

  /** Handles a submitted chat question: appends it, saves any "remember" fact, returns messages for AI. */
  fun submitQuestion(question: String): List<Pair<String, String>>? {
    val trimmed = question.trim()
    if (trimmed.isEmpty()) return null
    appendMessage(trimmed, PetMessageRole.USER)
    val fact = extractMemory(trimmed)
    if (fact != null) {
      val saved = addMemory(fact)
      if (saved != null) appendMessage("${text.memoryNote}: ${saved.text}", PetMessageRole.NOTE)
    }
    if (!PetServices.hasApiKey(context)) return null
    thinking = true
    appendMessage("Thinking...", PetMessageRole.THINKING)
    notifyChange()
    return buildPromptMessages()
  }

  fun finishReply(reply: String?, error: String?) {
    thinking = false
    if (messages.removeAll { it.role == PetMessageRole.THINKING }) {
      if (error != null) {
        appendMessage(error, PetMessageRole.ERROR)
      } else {
        val clean = reply?.trim().orEmpty()
        val finalReply = if (clean.isEmpty() || clean.equals("null", true) || clean.equals("undefined", true)) {
          "I am here with you. What else would you like to know?"
        } else clean
        appendMessage(finalReply, PetMessageRole.BOT)
      }
    }
    notifyChange()
  }

  fun buildPromptMessages(): List<Pair<String, String>> {
    val memoryBlock = if (memories.isEmpty()) "" else
      "\n\nThings your player asked you to remember:\n" +
        memories.joinToString("\n") { "- ${it.text}" } +
        "\nUse them naturally when they matter. Do not invent memories beyond this list. If the player asks you to remember something, confirm it in one short sentence."
    return listOf("system" to (text.prompt + memoryBlock)) +
      messages
        .filter { it.role == PetMessageRole.USER || it.role == PetMessageRole.BOT }
        .takeLast(12)
        .map { if (it.role == PetMessageRole.USER) "user" to it.text else "assistant" to it.text }
  }

  private fun appendMessage(message: String, role: PetMessageRole) {
    messages.add(PetMessage(role, message))
    if (messages.size > 120) messages.removeAt(0)
  }

  private fun notifyChange() = onChange?.invoke()

  companion object {
    val DOG_REACTIONS = mapOf(
      "bark" to ("WOOF!" to 1000L),
      "giggle" to ("hehehe!" to 1100L),
      "boop" to ("ACHOO!" to 1700L),
      "flap" to ("brrrr!" to 1200L),
      "wag" to ("yay!" to 1600L),
    )
  }
}
