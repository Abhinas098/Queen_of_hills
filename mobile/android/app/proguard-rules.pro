# ServeOps release R8 rules.
# The Flutter Gradle plugin and every plugin AAR (flutter_secure_storage, image_picker, printing,
# share_plus, url_launcher, …) ship their own consumer keep rules, so nothing extra is needed for
# them. Add rules here only for a reflection-based library that breaks in a release build.

# Flutter's deferred-components support references Play Core classes that this app does not use.
-dontwarn com.google.android.play.core.**
