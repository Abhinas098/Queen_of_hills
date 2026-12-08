import java.io.FileInputStream
import java.util.Base64
import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Upload-key signing for Play Store builds. RestroHub has its own key: `android/restrohub/key.properties`
// + `app/restrohub-keystore.jks`, both git-ignored; without them (e.g. a fresh checkout) release builds fall back to the debug key.
val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("restrohub/key.properties")
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(FileInputStream(keystorePropertiesFile))
}

// A store build is made with --dart-define=DISTRIBUTION=store (tool/build_release.ps1). Flutter passes
// every dart-define to Gradle, base64-encoded, in the "dart-defines" property.
val dartDefines: List<String> =
    (project.findProperty("dart-defines") as String?)
        ?.split(",")
        ?.filter { it.isNotEmpty() }
        ?.map { String(Base64.getDecoder().decode(it)) }
        ?: emptyList()
val storeBuild = "DISTRIBUTION=store" in dartDefines

android {
    namespace = "com.softynex.serveops.serveops_restaurant"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        // Required by ota_update (the in-app updater).
        isCoreLibraryDesugaringEnabled = true
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "com.softynex.restrohub"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    // Google Play forbids an app installing APKs itself: store builds drop the updater's permissions.
    sourceSets {
        if (storeBuild) getByName("release").manifest.srcFile("src/store/AndroidManifest.xml")
    }

    signingConfigs {
        create("release") {
            if (keystorePropertiesFile.exists()) {
                keyAlias = keystoreProperties["keyAlias"] as String
                keyPassword = keystoreProperties["keyPassword"] as String
                storeFile = file(keystoreProperties["storeFile"] as String)
                storePassword = keystoreProperties["storePassword"] as String
            }
        }
    }

    buildTypes {
        release {
            signingConfig = if (keystorePropertiesFile.exists()) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
            // R8 code shrinking + resource shrinking for store builds (smaller, harder to reverse).
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
}

// A Play Store bundle must be signed with the upload key — never silently with the debug key
// (Play rejects it, and a debug-signed release would be mistaken for a real one). APK builds keep
// the debug-key fallback so a fresh checkout can still produce a test APK.
gradle.taskGraph.whenReady {
    val wantsBundle = allTasks.any { it.name.startsWith("bundle") && it.name.endsWith("Release") }
    if (wantsBundle && !keystorePropertiesFile.exists()) {
        throw GradleException(
            "Release App Bundle needs android/restrohub/key.properties + the upload keystore " +
                "(see docs/release/SIGNING.md)."
        )
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")
}

flutter {
    source = "../.."
}
