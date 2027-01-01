package com.example.artgallery.pet

import android.Manifest
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlinx.coroutines.delay

private val Bg = Color(0xFF111215)
private val Card = Color(0xFF1B1E23)
private val StageTop = Color(0xFF262A2E)
private val StageBottom = Color(0xFF1A1D20)
private val TextMain = Color(0xFFF2F3F5)
private val TextDim = Color(0xFF9AA0AA)
private val Accent = Color(0xFF10B981)
private val AccentDark = Color(0xFF0E8F66)
private val UserBubble = Color(0xFF0E8F66)
private val BotBubble = Color(0xFF262B33)
private val NoteColor = Color(0xFFF2C36F)
private val ErrorColor = Color(0xFFF08A7E)
private val BarFullness = Color(0xFFF59E0B)
private val BarEnergy = Color(0xFF38BDF8)
private val BarJoy = Color(0xFFF472B6)

@Composable
fun PetScreen(onExit: () -> Unit) {
  val context = LocalContext.current
  val focusManager = LocalFocusManager.current
  val mainHandler = remember { Handler(Looper.getMainLooper()) }

  val state = remember { PetState(context) }
  val audio = remember { PetAudio(context) }
  val voice = remember { PetVoice(context) }
  val speech = remember { PetSpeech(context) }

  var revision by remember { mutableIntStateOf(0) }
  var showSettings by remember { mutableStateOf(false) }
  var draft by remember { mutableStateOf("") }
  var name by remember { mutableStateOf(PetPrefs.companionName(context)) }
  var listening by remember { mutableStateOf(false) }
  var micStatus by remember { mutableStateOf<String?>(null) }
  var stageError by remember { mutableStateOf<String?>(null) }
  var crashStack by remember { mutableStateOf(PetCrashLog.read(context)) }

  DisposableEffect(Unit) {
    state.onChange = {
      if (Looper.myLooper() == Looper.getMainLooper()) revision++
      else mainHandler.post { revision++ }
    }
    onDispose {
      audio.release()
      voice.release()
      speech.destroy()
    }
  }

  // Bubble auto-hide, matching the web's 1400 ms bubble timer.
  LaunchedEffect(Unit) {
    while (true) {
      delay(220)
      state.clearBubbleIfExpired()
    }
  }

  val stage = remember {
    PetStage(
      context,
      object : PetStage.Callbacks {
        override fun onReady() {
          mainHandler.post { stageError = null }
        }

        override fun onFailure(message: String) {
          mainHandler.post { stageError = message }
        }
      },
    )
  }

  // Wire taps after construction so the callback can call back into the stage.
  LaunchedEffect(stage) {
    // Construction is fully finished here, so starting the Choreographer loop
    // cannot hit Kotlin init-order nulls.
    stage.start()
    stage.onTap = { zone, relativeX ->
      val result = state.touch(zone, relativeX)
      audio.bark()
      // The web build also played a pitch blip; it is intentionally omitted
      // here because the lazily-loaded SoundPool clip produced a click on
      // first tap. The enveloped woof is the tap sound.
      // The web build only plays the zone reaction for ordinary taps; the
      // third quick tap triggers the zoomies bubble/care burst instead.
      if (!result.zoomies) stage.react(result.reaction)
      if (result.speak) voice.speak(result.reply)
    }
  }

  DisposableEffect(Unit) {
    onDispose {
      // Fast UI stop; defer the blocking Filament engine teardown so leaving
      // the screen (and reopening) never blocks the transition. The delayed
      // task runs in the dedicated :pet process's idle main thread.
      stage.stop()
      mainHandler.postDelayed({ stage.releaseEngine() }, 1200L)
    }
  }
  LifecycleEventEffect(Lifecycle.Event.ON_PAUSE) {
    // Drop the chat-field focus so returning to the cached screen does not
    // auto-open the keyboard; the player taps the field when they want to type.
    focusManager.clearFocus()
    stage.setActive(false)
  }
  LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { stage.setActive(true) }

  val micPermission = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestPermission(),
  ) { granted ->
    if (granted) {
      startVoiceInput(state, speech, voice, context) { listening = it }
    } else {
      micStatus = "Microphone permission is needed for voice input."
    }
  }

  fun onMicClick() {
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO)
      == PackageManager.PERMISSION_GRANTED
    ) {
      startVoiceInput(state, speech, voice, context) { listening = it }
    } else {
      micPermission.launch(Manifest.permission.RECORD_AUDIO)
    }
  }

  fun submitChat(raw: String) {
    val question = raw.trim()
    if (question.isEmpty()) return
    val messages = state.submitQuestion(question)
    if (messages == null) {
      if (!PetServices.hasApiKey(context)) {
        showSettings = true
        micStatus = "Add your OpenRouter API key to start a conversation."
      }
      return
    }
    PetServices.ask(context, messages) { reply, error ->
      mainHandler.post {
        state.finishReply(reply, error)
        if (reply != null) voice.speak(reply)
      }
    }
  }

  BackHandler(enabled = showSettings) { showSettings = false }

  // Pause the Filament loop while the settings dialog covers the stage.
  LaunchedEffect(showSettings) { stage.setActive(!showSettings) }

  if (showSettings) {
    androidx.compose.ui.window.Dialog(
      onDismissRequest = { showSettings = false },
      properties = androidx.compose.ui.window.DialogProperties(
        usePlatformDefaultWidth = false,
        decorFitsSystemWindows = false,
      ),
    ) {
      PetSettingsScreen(
        state = state,
        initialName = name,
        onNameChange = {
          name = it
          PetPrefs.saveCompanionName(context, it)
        },
        onBack = { showSettings = false },
      )
    }
  }

  // Reading revision subscribes this scope to every state change.
  @Suppress("UNUSED_VARIABLE")
  val tick = revision

  if (crashStack != null) {
    androidx.compose.ui.window.Dialog(
      onDismissRequest = {
        PetCrashLog.clear(context)
        crashStack = null
      },
    ) {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .heightIn(max = 560.dp)
          .clip(RoundedCornerShape(18.dp))
          .background(Card)
          .padding(16.dp),
      ) {
        Text(
          "Pet crashed last open",
          color = ErrorColor,
          fontSize = 16.sp,
          fontWeight = FontWeight.ExtraBold,
        )
        Spacer(Modifier.height(8.dp))
        Text(
          crashStack!!,
          color = TextMain,
          fontSize = 10.sp,
          lineHeight = 13.sp,
          modifier = Modifier
            .fillMaxWidth()
            .height(360.dp)
            .verticalScroll(rememberScrollState()),
        )
        Spacer(Modifier.height(12.dp))
        Button(
          onClick = {
            PetCrashLog.clear(context)
            crashStack = null
          },
          modifier = Modifier.fillMaxWidth(),
          colors = ButtonDefaults.buttonColors(containerColor = Accent),
        ) { Text("Clear and continue", fontWeight = FontWeight.Bold) }
      }
    }
  }

  // While the keyboard is open, collapse the 3D stage so the chat keeps a
  // large, visible area instead of being pushed behind the IME. A snap (not an
  // animated height) avoids recreating the Filament swapchain every frame.
  val density = LocalDensity.current
  val keyboardOpen = WindowInsets.ime.getBottom(density) > 0
  val stageHeight = if (keyboardOpen) 0.dp else 252.dp

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(Bg)
      .windowInsetsPadding(WindowInsets.safeDrawing)
      .padding(horizontal = 14.dp, vertical = 8.dp),
    verticalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    PetTopBar(
      name = name,
      onNameChange = {
        name = it.take(24)
        PetPrefs.saveCompanionName(context, it)
      },
      onBack = onExit,
      onSettings = { showSettings = true },
    )

    // ---- 3D stage card ----
    Box(
      modifier = Modifier
        .fillMaxWidth()
        .height(stageHeight)
        .clip(RoundedCornerShape(18.dp))
        .background(
          androidx.compose.ui.graphics.Brush.linearGradient(
            listOf(StageTop, StageBottom),
          ),
        ),
    ) {
      androidx.compose.ui.viewinterop.AndroidView(
        factory = { stage.surfaceView },
        modifier = Modifier.fillMaxSize(),
      )

      // Readability scrims over the bright nature background (no pointer
      // handlers, so drags/taps pass through to the SurfaceView).
      Box(
        Modifier
          .align(Alignment.TopStart)
          .fillMaxWidth()
          .height(66.dp)
          .background(
            androidx.compose.ui.graphics.Brush.verticalGradient(
              listOf(Color(0x66000000), Color(0x00000000)),
            ),
          ),
      )
      Box(
        Modifier
          .align(Alignment.BottomStart)
          .fillMaxWidth()
          .height(58.dp)
          .background(
            androidx.compose.ui.graphics.Brush.verticalGradient(
              listOf(Color(0x00000000), Color(0x59000000)),
            ),
          ),
      )

      if (stageError != null) {
        // Filament failed to initialise: keep the pet tappable via the fallback.
        Box(
          modifier = Modifier
            .fillMaxSize()
            .clickable {
              val r = state.touch(PetZone.BARK, 0.5f)
              audio.bark(); voice.speak(r.reply)
            },
          contentAlignment = Alignment.Center,
        ) {
          Text("🐶", fontSize = 84.sp)
        }
      }

      // Mood + bond overlay.
      Row(
        modifier = Modifier
          .align(Alignment.TopStart)
          .fillMaxWidth()
          .padding(10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Box(
            Modifier
              .size(8.dp)
              .clip(CircleShape)
              .background(Accent),
          )
          Spacer(Modifier.width(6.dp))
          Text(
            state.moodText,
            color = TextMain,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
          )
        }
        Box(
          Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(Color(0x14FF9C89))
            .padding(horizontal = 8.dp, vertical = 3.dp),
        ) {
          Text("❤️ ${state.care.bond}", color = Color(0xFFF2AB98), fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
      }

      // Speech bubble.
      state.bubble?.let { bubble ->
        Box(
          modifier = Modifier
            .align(Alignment.TopCenter)
            .padding(top = 44.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(Color(0xF2FFFFFF))
            .padding(horizontal = 14.dp, vertical = 8.dp),
        ) {
          Text(bubble, color = Color(0xFF3A2412), fontSize = 14.sp, fontWeight = FontWeight.ExtraBold)
        }
      }

      // Level chip bottom-start.
      Text(
        state.text.level(state.level),
        color = TextDim,
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
          .align(Alignment.BottomStart)
          .padding(10.dp),
      )
    }

    // ---- Needs ----
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
      NeedBar(state.text.feed, state.care.fullness, BarFullness, Modifier.weight(1f))
      NeedBar(state.text.energy, state.care.energy, BarEnergy, Modifier.weight(1f))
      NeedBar(state.text.joy, state.care.joy, BarJoy, Modifier.weight(1f))
    }

    // ---- Care actions ----
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      CareButton("🍖 ${state.text.feed}", Modifier.weight(1f)) {
        val r = state.careAction("feed"); voice.speak(r.reply)
      }
      CareButton("🎾 ${state.text.play}", Modifier.weight(1f)) {
        val r = state.careAction("play"); voice.speak(r.reply)
      }
      CareButton("💤 ${state.text.rest}", Modifier.weight(1f)) {
        val r = state.careAction("rest"); voice.speak(r.reply)
      }
    }

    // ---- Chat ----
    PetChatPanel(
      state = state,
      draft = draft,
      onDraftChange = { draft = it },
      onSend = {
        submitChat(draft)
        draft = ""
      },
      onMic = { onMicClick() },
      listening = listening,
      micStatus = micStatus,
      modifier = Modifier
        .fillMaxWidth()
        .weight(1f)
        .heightIn(min = 200.dp),
    )
  }
}

private fun startVoiceInput(
  state: PetState,
  speech: PetSpeech,
  voice: PetVoice,
  context: android.content.Context,
  setListening: (Boolean) -> Unit,
) {
  if (!speech.isAvailable) return
  setListening(true)
  speech.listen(
    state.language,
    onResult = { text ->
      setListening(false)
      if (!text.isNullOrBlank()) {
        // The web auto-submits recognised speech.
        val messages = state.submitQuestion(text)
        if (messages != null) {
          PetServices.ask(context, messages) { reply, error ->
            Handler(Looper.getMainLooper()).post {
              state.finishReply(reply, error)
              if (reply != null) voice.speak(reply)
            }
          }
        }
      }
    },
    onError = { setListening(false) },
  )
}

@Composable
private fun PetTopBar(
  name: String,
  onNameChange: (String) -> Unit,
  onBack: () -> Unit,
  onSettings: () -> Unit,
) {
  Row(
    modifier = Modifier
      .fillMaxWidth()
      .heightIn(min = 52.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Box(
      Modifier
        .size(40.dp)
        .clip(CircleShape)
        .clickable(onClick = onBack),
      contentAlignment = Alignment.Center,
    ) { Text("‹", color = TextMain, fontSize = 30.sp) }

    // BasicTextField sizes to its text line, so descenders (g/y/p) are never
    // clipped the way the default OutlinedTextField padding inside a 46dp bar
    // clipped the bottom of the name.
    BasicTextField(
      value = name,
      onValueChange = onNameChange,
      singleLine = true,
      textStyle = androidx.compose.ui.text.TextStyle(
        color = TextMain,
        fontSize = 17.sp,
        fontWeight = FontWeight.Bold,
        textAlign = TextAlign.Center,
        lineHeight = 22.sp,
      ),
      cursorBrush = androidx.compose.ui.graphics.SolidColor(Accent),
      keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
      modifier = Modifier
        .weight(1f)
        .padding(horizontal = 6.dp, vertical = 6.dp),
      decorationBox = { inner ->
        Box(
          modifier = Modifier.fillMaxWidth(),
          contentAlignment = Alignment.Center,
        ) { inner() }
      },
    )

    Box(
      Modifier
        .size(40.dp)
        .clip(CircleShape)
        .clickable(onClick = onSettings),
      contentAlignment = Alignment.Center,
    ) { Text("⚙", color = TextMain, fontSize = 20.sp) }
  }
}

@Composable
private fun NeedBar(label: String, value: Int, color: Color, modifier: Modifier = Modifier) {
  Column(modifier) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
      Text(label, color = TextDim, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
      Text("$value", color = TextDim, fontSize = 11.sp)
    }
    Spacer(Modifier.height(3.dp))
    LinearProgressIndicator(
      progress = { value / 100f },
      modifier = Modifier
        .fillMaxWidth()
        .height(7.dp)
        .clip(RoundedCornerShape(4.dp)),
      color = color,
      trackColor = Color(0x22FFFFFF),
    )
  }
}

@Composable
private fun CareButton(label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
  Button(
    onClick = onClick,
    modifier = modifier.height(44.dp),
    shape = RoundedCornerShape(14.dp),
    colors = ButtonDefaults.buttonColors(containerColor = AccentDark, contentColor = Color.White),
    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp),
  ) {
    Text(label, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1)
  }
}

@Composable
private fun PetChatPanel(
  state: PetState,
  draft: String,
  onDraftChange: (String) -> Unit,
  onSend: () -> Unit,
  onMic: () -> Unit,
  listening: Boolean,
  micStatus: String?,
  modifier: Modifier = Modifier,
) {
  val listState = rememberLazyListState()
  val lastMessageId = state.messages.lastOrNull()?.id
  LaunchedEffect(lastMessageId) {
    val last = state.messages.lastIndex
    if (last >= 0) {
      // Instant scroll (matching the web's scrollTop = scrollHeight) so a new
      // question/reply is never left below the fold after the keyboard closes.
      runCatching { listState.scrollToItem(last) }
    }
  }

  Column(
    modifier = modifier
      .clip(RoundedCornerShape(18.dp))
      .background(Card)
      .padding(8.dp),
  ) {
    LazyColumn(
      state = listState,
      modifier = Modifier
        .weight(1f)
        .fillMaxWidth(),
      verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
      items(state.messages, key = { it.id }) { msg ->
        ChatBubble(msg)
      }
    }

    if (micStatus != null) {
      Text(micStatus, color = NoteColor, fontSize = 11.sp, modifier = Modifier.padding(top = 4.dp))
    }

    Row(
      modifier = Modifier
        .fillMaxWidth()
        .padding(top = 6.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Box(
        Modifier
          .size(42.dp)
          .clip(CircleShape)
          .background(if (listening) ErrorColor else Color(0x22FFFFFF))
          .clickable(onClick = onMic),
        contentAlignment = Alignment.Center,
      ) { Text(if (listening) "●" else "🎤", fontSize = 17.sp) }

      Spacer(Modifier.width(6.dp))

      OutlinedTextField(
        value = draft,
        onValueChange = onDraftChange,
        modifier = Modifier.weight(1f),
        singleLine = true,
        placeholder = { Text(state.text.askPlaceholder, fontSize = 13.sp, color = TextDim) },
        textStyle = androidx.compose.ui.text.TextStyle(color = TextMain, fontSize = 14.sp),
        shape = RoundedCornerShape(20.dp),
        colors = OutlinedTextFieldDefaults.colors(
          focusedBorderColor = Accent,
          unfocusedBorderColor = Color(0x33FFFFFF),
          focusedContainerColor = Color(0x14FFFFFF),
          unfocusedContainerColor = Color(0x0DFFFFFF),
        ),
        keyboardOptions = KeyboardOptions(
          keyboardType = KeyboardType.Text,
          imeAction = ImeAction.Send,
        ),
        keyboardActions = KeyboardActions(onSend = { onSend() }),
      )

      Spacer(Modifier.width(6.dp))

      Box(
        Modifier
          .size(42.dp)
          .clip(CircleShape)
          .background(Accent)
          .clickable(onClick = onSend),
        contentAlignment = Alignment.Center,
      ) { Text("➤", color = Color.White, fontSize = 16.sp) }
    }
  }
}

@Composable
private fun ChatBubble(msg: PetMessage) {
  val isUser = msg.role == PetMessageRole.USER
  val alignment = if (isUser) Alignment.End else Alignment.Start
  val bg = when (msg.role) {
    PetMessageRole.USER -> UserBubble
    PetMessageRole.BOT -> BotBubble
    PetMessageRole.THINKING -> Color(0x1FFFFFFF)
    PetMessageRole.NOTE -> Color(0x22F2C36F)
    PetMessageRole.ERROR -> Color(0x2AF08A7E)
  }
  val color = when (msg.role) {
    PetMessageRole.NOTE -> NoteColor
    PetMessageRole.ERROR -> ErrorColor
    PetMessageRole.THINKING -> TextDim
    else -> TextMain
  }
  val italic = msg.role == PetMessageRole.THINKING
  val isUrdu = hasUrdu(msg.text)

  Column(Modifier.fillMaxWidth(), horizontalAlignment = alignment) {
    Box(
      modifier = Modifier
        .widthIn(max = 300.dp)
        .clip(
          RoundedCornerShape(
            topStart = 16.dp,
            topEnd = 16.dp,
            bottomStart = if (isUser) 16.dp else 4.dp,
            bottomEnd = if (isUser) 4.dp else 16.dp,
          ),
        )
        .background(bg)
        .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
      Text(
        msg.text,
        color = color,
        fontSize = 13.5.sp,
        lineHeight = 18.sp,
        fontStyle = if (italic) androidx.compose.ui.text.font.FontStyle.Italic else androidx.compose.ui.text.font.FontStyle.Normal,
        textAlign = if (isUrdu) TextAlign.Right else TextAlign.Left,
      )
    }
  }
}

/* ------------------------------------------------------------------ */
/* Settings: memories, API key, language                               */
/* ------------------------------------------------------------------ */

@Composable
private fun PetSettingsScreen(
  state: PetState,
  initialName: String,
  onNameChange: (String) -> Unit,
  onBack: () -> Unit,
) {
  val context = LocalContext.current
  var memoryDraft by remember { mutableStateOf("") }
  var editingId by remember { mutableStateOf<String?>(null) }
  var editText by remember { mutableStateOf("") }
  var keyDraft by remember { mutableStateOf("") }
  var hasKey by remember { mutableStateOf(PetServices.hasApiKey(context)) }
  var keyStatus by remember {
    mutableStateOf(
      if (hasKey) "A saved key is ready. It is encrypted on this device."
      else state.text.statusAndroid,
    )
  }
  var name by remember { mutableStateOf(initialName) }

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(Bg)
      .windowInsetsPadding(WindowInsets.safeDrawing)
      .verticalScroll(rememberScrollState())
      .padding(horizontal = 16.dp, vertical = 10.dp),
  ) {
    Row(verticalAlignment = Alignment.CenterVertically) {
      Box(
        Modifier
          .size(40.dp)
          .clip(CircleShape)
          .clickable(onClick = onBack),
        contentAlignment = Alignment.Center,
      ) { Text("‹", color = TextMain, fontSize = 30.sp) }
      Text(
        state.text.settingsTitle,
        color = TextMain,
        fontSize = 20.sp,
        fontWeight = FontWeight.ExtraBold,
        modifier = Modifier.padding(start = 6.dp),
      )
    }

    Spacer(Modifier.height(14.dp))

    // Companion name
    SettingsLabel("Companion name")
    OutlinedTextField(
      value = name,
      onValueChange = {
        name = it.take(24)
        onNameChange(it)
      },
      singleLine = true,
      modifier = Modifier.fillMaxWidth(),
      placeholder = { Text("Doggo", color = TextDim) },
      colors = settingsFieldColors(),
    )

    Spacer(Modifier.height(18.dp))

    // Language
    SettingsLabel(state.text.petLanguage)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      LanguageChip("English", state.language == "en", Modifier.weight(1f)) { state.language = "en" }
      LanguageChip("اردو", state.language == "ur", Modifier.weight(1f)) { state.language = "ur" }
    }

    Spacer(Modifier.height(20.dp))

    // Memories
    SettingsLabel(state.text.memoriesTitle)
    Text(state.text.memoriesHelp, color = TextDim, fontSize = 12.sp, lineHeight = 17.sp)
    Spacer(Modifier.height(8.dp))

    Row(verticalAlignment = Alignment.CenterVertically) {
      OutlinedTextField(
        value = memoryDraft,
        onValueChange = { memoryDraft = it.take(280) },
        modifier = Modifier.weight(1f),
        singleLine = true,
        placeholder = { Text(state.text.memoryPlaceholder, fontSize = 13.sp, color = TextDim) },
        colors = settingsFieldColors(),
      )
      Spacer(Modifier.width(8.dp))
      Button(
        onClick = {
          state.addMemory(memoryDraft)
          memoryDraft = ""
        },
        colors = ButtonDefaults.buttonColors(containerColor = Accent),
      ) { Text(state.text.memoryAdd, fontWeight = FontWeight.Bold) }
    }

    Spacer(Modifier.height(10.dp))

    if (state.memories.isEmpty()) {
      Text(state.text.memoriesEmpty, color = TextDim, fontSize = 13.sp)
    } else {
      state.memories.forEach { memory ->
        MemoryRow(
          memory = memory,
          editing = editingId == memory.id,
          editText = editText,
          onEditChange = { editText = it },
          onStartEdit = {
            editingId = memory.id
            editText = memory.text
          },
          onSaveEdit = {
            state.updateMemory(memory.id, editText)
            editingId = null
          },
          onCancelEdit = { editingId = null },
          onDelete = { state.deleteMemory(memory.id) },
          editLabel = state.text.memoryEdit,
          saveLabel = state.text.memorySave,
          cancelLabel = state.text.memoryCancel,
          deleteLabel = state.text.memoryDelete,
        )
        Spacer(Modifier.height(6.dp))
      }
    }

    Spacer(Modifier.height(22.dp))

    // API key
    SettingsLabel(state.text.apiKeyLabel)
    OutlinedTextField(
      value = keyDraft,
      onValueChange = { keyDraft = it.take(512) },
      modifier = Modifier.fillMaxWidth(),
      singleLine = true,
      placeholder = { Text("sk-or-v1-...", color = TextDim) },
      keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
      colors = settingsFieldColors(),
    )
    Spacer(Modifier.height(8.dp))
    Button(
      onClick = {
        val key = keyDraft.trim()
        if (key.isEmpty()) {
          keyStatus = "Enter your OpenRouter API key first."
        } else if (PetServices.saveApiKey(context, key)) {
          keyDraft = ""
          hasKey = true
          keyStatus = "Key saved encrypted on this device. You can chat now."
        } else {
          keyStatus = "Could not encrypt and save the key on this device."
        }
      },
      modifier = Modifier.fillMaxWidth(),
      colors = ButtonDefaults.buttonColors(containerColor = Accent),
    ) { Text(state.text.saveKey, fontWeight = FontWeight.Bold) }

    if (hasKey) {
      Spacer(Modifier.height(8.dp))
      OutlinedButton(
        onClick = {
          PetServices.removeApiKey(context)
          hasKey = false
          keyStatus = "Saved key removed from this device."
        },
        modifier = Modifier.fillMaxWidth(),
      ) { Text(state.text.forgetKey, color = ErrorColor) }
    }

    Spacer(Modifier.height(8.dp))
    Text(keyStatus, color = TextDim, fontSize = 12.sp, lineHeight = 17.sp)

    Spacer(Modifier.height(22.dp))

    DiagnosticsSection()

    Spacer(Modifier.height(24.dp))
  }
}

@Composable
private fun DiagnosticsSection() {
  val context = LocalContext.current
  val clipboard = androidx.compose.ui.platform.LocalClipboardManager.current
  var log by remember {
    mutableStateOf(
      PetDiagnostics.read(context) +
        "\n\n--- Java crash ---\n" +
        (PetCrashLog.read(context) ?: "(none)"),
    )
  }
  fun refresh() {
    log = PetDiagnostics.read(context) +
      "\n\n--- Java crash ---\n" +
      (PetCrashLog.read(context) ?: "(none)")
  }

  SettingsLabel("Diagnostics / crash log")
  Text(
    "If the pet crashes on reopen, open Settings here and copy or share this log.",
    color = TextDim,
    fontSize = 12.sp,
    lineHeight = 17.sp,
  )
  Spacer(Modifier.height(8.dp))
  Box(
    modifier = Modifier
      .fillMaxWidth()
      .heightIn(max = 220.dp)
      .clip(RoundedCornerShape(12.dp))
      .background(Color(0x14FFFFFF))
      .padding(10.dp),
  ) {
    Text(
      log,
      color = TextMain,
      fontSize = 9.5.sp,
      lineHeight = 12.5.sp,
      modifier = Modifier.verticalScroll(rememberScrollState()),
    )
  }
  Spacer(Modifier.height(8.dp))
  Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    OutlinedButton(
      onClick = {
        clipboard.setText(androidx.compose.ui.text.AnnotatedString(log))
      },
      modifier = Modifier.weight(1f),
    ) { Text("Copy", color = TextMain, fontWeight = FontWeight.Bold) }
    OutlinedButton(
      onClick = {
        val send = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
          type = "text/plain"
          putExtra(android.content.Intent.EXTRA_SUBJECT, "Virtual Pet diagnostics")
          putExtra(android.content.Intent.EXTRA_TEXT, log)
        }
        runCatching {
          context.startActivity(android.content.Intent.createChooser(send, "Share pet log"))
        }
      },
      modifier = Modifier.weight(1f),
    ) { Text("Share", color = TextMain, fontWeight = FontWeight.Bold) }
    OutlinedButton(
      onClick = {
        PetDiagnostics.clear(context)
        PetCrashLog.clear(context)
        refresh()
      },
      modifier = Modifier.weight(1f),
    ) { Text("Clear", color = ErrorColor, fontWeight = FontWeight.Bold) }
  }
}

@Composable
private fun SettingsLabel(text: String) {
  Text(
    text,
    color = TextMain,
    fontSize = 14.sp,
    fontWeight = FontWeight.ExtraBold,
    modifier = Modifier.padding(bottom = 6.dp),
  )
}

@Composable
private fun LanguageChip(label: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
  Box(
    modifier = modifier
      .clip(RoundedCornerShape(12.dp))
      .background(if (selected) Accent else Color(0x1AFFFFFF))
      .clickable(onClick = onClick)
      .padding(vertical = 10.dp),
    contentAlignment = Alignment.Center,
  ) {
    Text(
      label,
      color = if (selected) Color.White else TextDim,
      fontWeight = FontWeight.Bold,
      fontSize = 14.sp,
    )
  }
}

@Composable
private fun MemoryRow(
  memory: PetPrefs.Memory,
  editing: Boolean,
  editText: String,
  onEditChange: (String) -> Unit,
  onStartEdit: () -> Unit,
  onSaveEdit: () -> Unit,
  onCancelEdit: () -> Unit,
  onDelete: () -> Unit,
  editLabel: String,
  saveLabel: String,
  cancelLabel: String,
  deleteLabel: String,
) {
  Row(
    modifier = Modifier
      .fillMaxWidth()
      .clip(RoundedCornerShape(12.dp))
      .background(Color(0x14FFFFFF))
      .padding(horizontal = 10.dp, vertical = 8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (editing) {
      OutlinedTextField(
        value = editText,
        onValueChange = onEditChange,
        modifier = Modifier.weight(1f),
        singleLine = true,
        colors = settingsFieldColors(),
      )
      Spacer(Modifier.width(6.dp))
      MemoryAction("✓", saveLabel, onSaveEdit)
      MemoryAction("✕", cancelLabel, onCancelEdit)
    } else {
      Text(
        memory.text,
        color = TextMain,
        fontSize = 13.sp,
        modifier = Modifier.weight(1f),
      )
      MemoryAction("✏️", editLabel, onStartEdit)
      MemoryAction("🗑️", deleteLabel, onDelete)
    }
  }
}

@Composable
private fun MemoryAction(icon: String, label: String, onClick: () -> Unit) {
  Box(
    Modifier
      .size(38.dp)
      .clip(CircleShape)
      .clickable(onClick = onClick),
    contentAlignment = Alignment.Center,
  ) { Text(icon, fontSize = 15.sp) }
}

@Composable
private fun settingsFieldColors() = OutlinedTextFieldDefaults.colors(
  focusedTextColor = TextMain,
  unfocusedTextColor = TextMain,
  focusedBorderColor = Accent,
  unfocusedBorderColor = Color(0x33FFFFFF),
  focusedContainerColor = Color(0x14FFFFFF),
  unfocusedContainerColor = Color(0x0DFFFFFF),
  cursorColor = Accent,
)
