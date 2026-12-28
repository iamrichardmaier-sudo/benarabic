# Wazn for Google TV

A small Android TV app that opens the review session at
https://waznarabic.com/tv full screen. All the screens come from the website
(`src/pages/tv/`), so changing the session never needs a new APK; this app only
gives Wazn a tile on the TV's home screen and passes the remote's Back button
to the page.

## Installing on the TV

1. On the TV, install **Downloader** (by AFTVnews) from the Play Store.
2. Settings → System → About → click *Android TV OS build* 7 times to turn on
   developer options; then Settings → Apps → Security & restrictions →
   *Unknown sources* → turn on **Downloader**.
3. Open Downloader, type `waznarabic.com/tvapp`, Go, then Install.
4. Open Wazn from the home screen (Apps row) and scan the QR code with your
   phone, or enter the code at waznarabic.com/tv/link.

## Building

Needs JDK 17+, Gradle 8.9+ and the Android SDK (platform 34, build-tools 34).

    cd android-tv
    echo "sdk.dir=$ANDROID_HOME" > local.properties
    WAZN_TV_KEYSTORE=/path/to/wazn-tv.jks WAZN_TV_KEYSTORE_PASSWORD=… gradle assembleRelease
    cp app/build/outputs/apk/release/app-release.apk ../public/downloads/wazn-tv.apk

An update must be signed with the same key as the installed app, or the TV
refuses it (uninstall first in that case). The key is not in the repository.
Bump `versionCode` in `app/build.gradle` for each new APK.
