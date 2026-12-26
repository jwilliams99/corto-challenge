# Encore | Brand assets

**v1.0 — approved monochrome design; vector conversion and production assets**

The approved reference is preserved byte-for-byte at `reference/approved-logo.png`. The master artwork contains outlined vector paths, including the original wordmark, so no font install is required. No symbol geometry was redesigned. The traced silhouette is a close conversion, not a mathematically identical reconstruction: at the source resolution the thresholded black-pixel intersection-over-union is 99.61%. See `reference/vector-proof.svg` for the source-size proof.

## Contents

- **master/** – outlined symbol, wordmark, stacked (approved lockup), horizontal (new arrangement), and stacked alias `encore-logo.svg`.
- **variants/** – black/white transparent SVG and PNG; white-on-black and black-on-white icons and stacked locks.
- **web/** – favicon (SVG, dark SVG and legacy multi-size ICO), Apple touch icon, PWA icons and maskable icon, manifest icon snippet.
- **android/res/** – adaptive launcher and themed icon layers, API 26/33 adaptive-icon definitions, traditional and round launcher icons at five densities, splash vector and night variant, tintable status vector and colour resources.
- **android/notification-png/** – optional notification bitmap densities for older integration paths.
- **android/play-store/** – app icon and feature artwork.
- **android/previews/** – previews only; not Android resources.
- **marketing/** – open graph artwork.
- **guidelines/** – usage guide.
- **scripts/** – reproducible generation from vector masters plus validation.

The approved colour system is monochrome only (#000000, #FFFFFF). No accent palette or application typeface is selected. The original wordmark is traced into outlines; it is not a font identification. Marketing tagline “Your music. Your DJ.” and the new horizontal lockup are proposed derivatives for review, not separately approved brand decisions.

## Web integration

Copy the files from `web/` into the project's public/static directory (adjust URLs for the hosting base path). Merge the manifest icons array into the existing web app manifest.

```html
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="icon" type="image/svg+xml" href="/favicon-dark.svg" media="(prefers-color-scheme: dark)">
<link rel="alternate icon" href="/favicon.ico">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:image" content="https://YOUR-HOST/og-image.png">
```

Copy `marketing/og-image.png` into that same public directory. Use the full absolute URL in Open Graph metadata. Use the transparent black or white SVG symbol/lockup as appropriate, not the icon with a baked-in background.

## Android and Android Auto

Merge **contents** of `android/res/` into your app module's `src/main/res/`; preserve existing resources and resolve naming collisions deliberately. This is a brand asset pack, not a complete Android app or an automatically modified repository.

Add/merge these attributes and metadata in the existing manifest, **not a new application element**:

```xml
<application
    android:icon="@mipmap/ic_launcher"
    android:roundIcon="@mipmap/ic_launcher_round">
    <meta-data
        android:name="androidx.car.app.TintableAttributionIcon"
        android:resource="@drawable/ic_encore_status" />
    <!-- Existing activities and media service -->
</application>
```

Android Auto and AAOS use the application launcher icon by default. The attribution icon is a monochrome vector for media cards. There is no need for a separate car launcher icon unless you explicitly want different branding. These resources do not declare the media service nor grant Android Auto eligibility.

Set notification small icon via your notification/Media3 integration to `R.drawable.ic_encore_status`. If using the AndroidX SplashScreen API, merge these into your existing starting theme (requires androidx.core:core-splashscreen):

```xml
<item name="windowSplashScreenBackground">@color/encore_splash_background</item>
<item name="windowSplashScreenAnimatedIcon">@drawable/ic_encore_splash</item>
```

Keep your existing postSplashScreenTheme and launch lifecycle; call installSplashScreen() where applicable.

Adaptive artwork occupies a central 62 dp diameter of the 108 dp layers (within the 66 dp safe region). Themed icon artwork uses alpha/monochrome paths; background is a solid white colour resource. API-33+ XML declares the monochrome layer. The static splash artwork fits within the 192 dp safe area of a 288 dp canvas. The system controls clipping, tinting and animation. Test actual rendering on a phone and Android Auto DHU before release. The smallest icons may lose the fine vinyl groove detail through normal rasterisation; the approved geometry is unchanged.

The Play Store icon is 512×512 RGBA PNG; feature artwork is 1024×500 RGB PNG. These are not screenshots or a complete Play listing. Review them in Play Console.

## Regenerate

Requires Python 3, Inkscape CLI and ImageMagick 7 (`magick` on PATH). From this folder:

```sh
bash scripts/generate-assets.sh
python3 scripts/verify-assets.py
```

The verification script uses Pillow and checks raster sizes/format, XML validity, SVG vector-only master integrity and multi-size favicon. It does not replace building/validating the Android project with Gradle/aapt2. Do not manually edit derived assets. If the design is deliberately revised, replace the canonical `master/encore-symbol.svg` and/or `master/encore-wordmark.svg`, review the stacked positioning and regenerate the variants and layout masters. The supplied layout masters correspond to this approved version.

## References

- Android adaptive icons: https://developer.android.com/develop/ui/compose/system/icon_design_adaptive
- Android splash screen: https://developer.android.com/develop/ui/views/launch/splash-screen/
- Android Auto media icons: https://developer.android.com/training/cars/media/configure-manifest
- Google Play preview artwork: https://support.google.com/googleplay/android-developer/answer/9866151
