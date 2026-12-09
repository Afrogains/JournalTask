-keep class com.getcapacitor.** { *; }
-keep class com.afrogains.folio.** { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,JavascriptInterface
