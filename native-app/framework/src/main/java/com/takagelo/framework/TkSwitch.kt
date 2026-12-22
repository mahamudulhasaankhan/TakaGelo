package com.takagelo.framework

import android.content.Context
import android.widget.Switch

/**
 * Framework7-style toggle (`f7-toggle`): green track when on.
 * A framework `Switch` restyled with our own track/thumb drawables —
 * same API as android.widget.Switch (isChecked + listener).
 */
class TkSwitch(context: Context) : Switch(context) {

    init {
        showText = false
        trackDrawable = context.getDrawable(R.drawable.switch_track)
        thumbDrawable = context.getDrawable(R.drawable.switch_thumb)
        val density = resources.displayMetrics.density
        thumbTextPadding = (2 * density).toInt()
    }
}
