# Keep Kotlinx Serialization models & generated serializers
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt

-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.cloudsentinel.mobile.core.network.**$$serializer { *; }
-keepclassmembers class com.cloudsentinel.mobile.core.network.** {
    *** Companion;
}
-keepclasseswithmembers class com.cloudsentinel.mobile.core.network.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep class com.cloudsentinel.mobile.core.network.** { *; }

# Retrofit & OkHttp
-keepattributes Signature, Exceptions
-keepclassmembers,allowshrinking,allowobfuscation interface * {
    @retrofit2.http.* <methods>;
}
-dontwarn org.codehaus.mojo.animal_sniffer.IgnoreJRERequirement
-dontwarn javax.annotation.**
-dontwarn kotlin.Unit
-dontwarn retrofit2.Platform
-dontwarn okhttp3.internal.platform.**

# Tink (AndroidX Security Crypto)
-keepclassmembers class * extends com.google.crypto.tink.shaded.protobuf.GeneratedMessageLite {
    <fields>;
}
