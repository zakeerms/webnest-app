package com.webnestapp

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "WebNest"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  override fun onCreate(savedInstanceState: Bundle?) {
    // Only rewrite a fresh share, not one replayed after the activity is recreated.
    if (savedInstanceState == null) {
      convertShareIntent(intent)
    }
    super.onCreate(savedInstanceState)
  }

  override fun onNewIntent(intent: Intent) {
    convertShareIntent(intent)
    setIntent(intent)
    super.onNewIntent(intent)
  }

  /**
   * A browser's "Share" sends ACTION_SEND with the page link as text. React Native's Linking
   * only reads ACTION_VIEW links, so turn it into webnest://add?url=… and let the JS side
   * (src/services/shareIntake.ts) pick the link out of the text and add it.
   */
  private fun convertShareIntent(intent: Intent?) {
    if (intent?.action != Intent.ACTION_SEND) {
      return
    }
    val text =
        intent.getStringExtra(Intent.EXTRA_TEXT)
            ?: intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
            ?: return
    intent.action = Intent.ACTION_VIEW
    intent.data = Uri.parse("webnest://add?url=" + Uri.encode(text))
  }
}
