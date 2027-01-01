import java.util.Properties

plugins {
  alias(libs.plugins.android.application)
  alias(libs.plugins.compose.compiler)
}

// Release signing credentials live in keystore.properties at the repo root,
// which is gitignored. The file is optional on purpose: a machine that only
// ever builds debug, or a CI checkout without secrets, must still configure
// successfully. Run tools/make-release-key.ps1 to generate both files.
//
// The type is imported rather than written as java.util.Properties because the
// "java" extension in scope in a Kotlin DSL script shadows the java package,
// which leaves the fully qualified name unresolved.
val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("keystore.properties")
if (keystorePropertiesFile.exists()) {
    keystorePropertiesFile.inputStream().use { input ->
        keystoreProperties.load(input)
    }
}
val hasReleaseSigning = keystoreProperties.getProperty("storeFile") != null &&
    keystoreProperties.getProperty("storePassword") != null &&
    keystoreProperties.getProperty("keyAlias") != null &&
    keystoreProperties.getProperty("keyPassword") != null

android {
    namespace = "com.example.artgallery"
    // Filament 1.82's AAR metadata requires API 37 to compile against; the
    // android-37 platform is installed on this machine. targetSdk stays 36 so
    // runtime behaviour/opt-ins do not change in this release.
    compileSdk = 37
    // The NDK is only used to strip the packaged native libraries. Pin the
    // installed r29 side-by-side NDK: the default resolution picked an older
    // install whose llvm-strip is missing on this machine.
    ndkVersion = "29.0.14206865"
    defaultConfig {
        applicationId = "com.example.artgallery"
        // Android 9 / API 28 is the floor. Raising it from 24 drops Android
        // 7.x-8.1, which we no longer support: it matches the native Horizon
        // toolchain's floor, lifts the WebView baseline to a modern Chromium,
        // and removes the legacy-storage and background-execution branches
        // those releases needed. Nothing in this module targets API 24-27
        // specifically, so the bump needs no runtime shims.
        minSdk = 28
        targetSdk = 36
        // Bumped for every release build: an installer treats a package with
        // the same version code as "already installed" and refuses to replace
        // it, so the fix builds would never reach the device.
        // 47 / 1.42 = Starling 0.9.3 (Sunrise), single-job native coach
        //              analysis with the compact NNUE and dotprod/NEON kernels.
        // 46 / 1.41 = coach program, exercises, opening theory and board
        //              chrome; asset responses are no longer cached.
        // 45 / 1.40 = Starling forked in as the fourth game, with shared
        // storage and in-app updating.
        // 44 / 1.39 = Flappy Bird gets a Customize button bundling ten
        // hand-painted cosmetic themes (Classic, Sunset Bay, Midnight Metro,
        // Halloween, Christmas, New Year, Valentine's, Easter, Candy Land,
        // Coral Lagoon). Each theme ships sky, bird, pipes and ground as a
        // matched set so they never clash. Flappy Bird renders on tap and
        // adds haptics, '+1' floater, NEW BEST ribbon, and static Classic Day.
        // 70 / 1.46 = upgrade bundled Starling payload to 0.9.4.
        // 69 / 1.45 = fix cross-process companion-name refresh on the launcher;
        // 68 = prune stale Starling module/update/cache data after an update
        // and remove obsolete web-game development artifacts.
        // 67 / 1.44 = fix nature GLB material packing (compact colour descriptors
        // were written raw, making the diorama render with default white).
        // 66 = detailed flowers/shadow/clearing/bushes; 65 = camera-safe rings.
        versionCode = 70
        versionName = "1.46"
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                // storeFile is relative to the repo root, so resolve it there
                // rather than against the app module.
                storeFile = rootProject.file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            // Without a signing config Gradle emits app-release-unsigned.apk,
            // and Android refuses to install an unsigned APK at all. The build
            // still succeeds, so the failure only shows up on the phone, which
            // makes it easy to misattribute to the code. Attach the signing
            // config whenever the credentials are present.
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }

            // R8 shrinking and obfuscation. Both are required for the release
            // build to actually obfuscate: isMinifyEnabled is what runs R8 at
            // all, and isShrinkResources removes the unused assets that would
            // otherwise ship in the APK.
            //
            // The obfuscation is only safe because proguard-rules.pro keeps the
            // WebView bridge and the serialization surface, both of which are
            // reached by reflection. See that file before changing anything
            // about the bridge.
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            // Keep a mapping file so release stack traces can still be read.
            // It is written into the build directory and is gitignored.
            isDebuggable = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
      compose = true
      aidl = false
      buildConfig = false
      shaders = false
    }

    packaging {
      resources {
        excludes += "/META-INF/{AL2.0,LGPL2.1}"
      }
      jniLibs {
        // Starling is a prebuilt Rust NativeActivity. Its libraries must be
        // extracted at install time so NativeActivity can load them, and the
        // Java launchers it runs to prepare game files must be executable
        // files on disk rather than entries inside the APK.
        useLegacyPackaging = true
      }
    }
}

kotlin {
    jvmToolchain(17)
}

dependencies {
  val composeBom = platform(libs.androidx.compose.bom)
  implementation(composeBom)
  androidTestImplementation(composeBom)

  // Core Android dependencies
  implementation(libs.androidx.core.ktx)
  implementation(libs.androidx.lifecycle.runtime.ktx)
  implementation(libs.androidx.activity.compose)
    // Serves the web assets over an https origin so the Stockfish Web Worker
    // can be constructed. See the asset loader setup in MainActivity.
    implementation(libs.androidx.webkit)
  // Native glTF renderer for the Virtual Pet's Blender-authored dog stage.
  implementation(libs.filament.android)
  implementation(libs.filament.gltfio)
  implementation(libs.filament.utils)

  // Compose
  implementation(libs.androidx.compose.ui)
  implementation(libs.androidx.compose.ui.tooling.preview)
  implementation(libs.androidx.compose.material3)
  // Tooling
  debugImplementation(libs.androidx.compose.ui.tooling)
  // Instrumented tests
  androidTestImplementation(libs.androidx.compose.ui.test.junit4)
  debugImplementation(libs.androidx.compose.ui.test.manifest)

  // Local tests: jUnit, coroutines, Android runner
  testImplementation(libs.junit)
  testImplementation(libs.kotlinx.coroutines.test)

  // Instrumented tests: jUnit rules and runners
  androidTestImplementation(libs.androidx.test.core)
  androidTestImplementation(libs.androidx.test.ext.junit)
  androidTestImplementation(libs.androidx.test.runner)
  androidTestImplementation(libs.androidx.test.espresso.core)
}
