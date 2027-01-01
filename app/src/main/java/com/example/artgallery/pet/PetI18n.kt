package com.example.artgallery.pet

/** Ported 1:1 from PET_TEXT and PET_PROMPTS in app.js. */
data class PetText(
  val moodHappy: String,
  val moodTired: String,
  val moodHungry: String,
  val moodPlayful: String,
  val feed: String,
  val energy: String,
  val joy: String,
  val play: String,
  val rest: String,
  val askPlaceholder: String,
  val greeting: String,
  val level: (Int) -> String,
  val settingsTitle: String,
  val settingsKicker: String,
  val settingsHeading: String,
  val memoriesTitle: String,
  val memoriesHelp: String,
  val memoryPlaceholder: String,
  val memoryAdd: String,
  val memoriesEmpty: String,
  val memoryEdit: String,
  val memorySave: String,
  val memoryCancel: String,
  val memoryDelete: String,
  val memoryNote: String,
  val backToGames: String,
  val apiKeyLabel: String,
  val petLanguage: String,
  val saveKey: String,
  val forgetKey: String,
  val statusAndroid: String,
  val playReply: String,
  val moodChat: String,
  val prompt: String,
) {
  companion object {
    fun forLanguage(language: String): PetText = if (language == "ur") UR else EN
  }
}

private val EN = PetText(
  moodHappy = "Happy and energetic",
  moodTired = "A little tired",
  moodHungry = "I am hungry",
  moodPlayful = "Let us play!",
  feed = "Feed",
  energy = "Energy",
  joy = "Joy",
  play = "Play",
  rest = "Rest",
  askPlaceholder = "Ask your pet something...",
  greeting = "Hi! Pet me or ask me anything.",
  level = { "Friendship · Level $it" },
  settingsTitle = "Voice and AI settings",
  settingsKicker = "Your companion",
  settingsHeading = "Settings",
  memoriesTitle = "Things I remember",
  memoriesHelp = "Anything saved here is given to your pet in every chat. You can also just say \"remember this\" in a message.",
  memoryPlaceholder = "Something to remember...",
  memoryAdd = "Add",
  memoriesEmpty = "Nothing saved yet.",
  memoryEdit = "Edit",
  memorySave = "Save",
  memoryCancel = "Cancel",
  memoryDelete = "Delete",
  memoryNote = "Saved to memories",
  backToGames = "Back to the games",
  apiKeyLabel = "OpenRouter API key",
  petLanguage = "Pet language",
  saveKey = "Save key securely",
  forgetKey = "Forget saved key",
  statusAndroid = "On Android, saved API keys are encrypted on this device.",
  playReply = "Yay! Zoomies time! Playing with you is the best!",
  moodChat = "Nice to hear from you!",
  prompt = "You are a friendly, playful virtual pet dog in a mobile game. Speak simply and warmly. If the player asks you to write a story, write a full story — never give a one-line reply. If the player writes in Urdu, reply in Urdu.",
)

private val UR = PetText(
  moodHappy = "خوش اور پُرجوش",
  moodTired = "تھوڑا تھک گیا ہوں",
  moodHungry = "مجھے بھوک لگی ہے",
  moodPlayful = "آپ کے ساتھ کھیلنا ہے",
  feed = "پیٹ",
  energy = "توانائی",
  joy = "خوشی",
  play = "کھیل",
  rest = "آرام",
  askPlaceholder = "اپنے پالتو سے کچھ پوچھیں...",
  greeting = "سلام! مجھے پیار کریں یا کوئی سوال پوچھیں۔",
  level = { "دوستی · سطح $it" },
  settingsTitle = "آواز اور اے آئی سیٹنگز",
  settingsKicker = "آپ کا ساتھی",
  settingsHeading = "سیٹنگز",
  memoriesTitle = "وہ باتیں جو مجھے یاد ہیں",
  memoriesHelp = "یہاں محفوظ کی گئی باتیں ہر بات چیت میں آپ کے پالتو کو بتائی جاتی ہیں۔ آپ چیٹ میں \"یاد رکھنا\" بھی لکھ سکتے ہیں۔",
  memoryPlaceholder = "یاد رکھنے کے لیے کچھ لکھیں...",
  memoryAdd = "شامل کریں",
  memoriesEmpty = "ابھی کچھ محفوظ نہیں ہے۔",
  memoryEdit = "تبدیل کریں",
  memorySave = "محفوظ کریں",
  memoryCancel = "منسوخ",
  memoryDelete = "حذف کریں",
  memoryNote = "یادوں میں محفوظ کر لیا",
  backToGames = "کھیلوں پر واپس",
  apiKeyLabel = "OpenRouter API کلید",
  petLanguage = "پالتو کی زبان",
  saveKey = "کلید محفوظ کریں",
  forgetKey = "محفوظ کلید بھول جائیں",
  statusAndroid = "Android پر محفوظ کیز اس آلے پر خفیہ رہتی ہیں۔",
  playReply = "واہ! زومیز کا وقت! آپ کے ساتھ کھیلنا مزے کا ہے!",
  moodChat = "آپ سے بات کر کے خوشی ہوئی",
  prompt = "آپ ایک موبائل گیم کے دوستانہ اور شوخ ورچوئل پالتو کتے ہیں۔ سادہ اور پُرجوش انداز میں بات کریں۔ اگر کھلاڑی کہانی مانگے تو پوری کہانی لکھیں۔ اگر کھلاڑی اردو میں لکھے تو اردو میں جواب دیں۔",
)

private val ENGLISH_MEMORY = Regex(
  "^(?:please\\s+)?remember(?:\\s+(?:this|that|it))?\\s*[:,]?\\s+([\\s\\S]+)$",
  RegexOption.IGNORE_CASE
)
private val URDU_MEMORY = Regex("(?:یاد\\s*رکھنا|یاد\\s*رکھو|یاد\\s*رکھیں|یاد\\s*رکھ)[\\s:،,!.۔]*$")
private val ROMAN_URDU_MEMORY = Regex(
  "^(.*?)[,،]?\\s*(?:please\\s+)?yaad\\s*(?:rakhna|rakho|rakhein|rakh)\\s*[.!]?$",
  RegexOption.IGNORE_CASE
)

/** Recognises "remember this" and "یاد رکھنا" / "yaad rakhna" commands. */
fun extractMemory(raw: String): String? {
  val text = raw.trim()
  if (text.isEmpty()) return null
  ENGLISH_MEMORY.matchEntire(text)?.groupValues?.getOrNull(1)?.trim()?.takeIf { it.isNotEmpty() }
    ?.let { return it }
  if (URDU_MEMORY.containsMatchIn(text)) {
    val body = text.replace(URDU_MEMORY, "").trimEnd(' ', '،', ',', ':')
    if (body.isNotEmpty()) return body
  }
  ROMAN_URDU_MEMORY.matchEntire(text)?.groupValues?.getOrNull(1)?.trim()?.takeIf { it.isNotEmpty() }
    ?.let { return it }
  return null
}

fun hasUrdu(text: String): Boolean = text.any { it.code in 0x0600..0x06FF }
