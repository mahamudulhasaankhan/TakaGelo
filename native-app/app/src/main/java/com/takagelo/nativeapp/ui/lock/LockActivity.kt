package com.takagelo.nativeapp.ui.lock

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.Toast
import com.takagelo.nativeapp.MainActivity
import com.takagelo.nativeapp.ui.Ui

/** PIN unlock screen shown at startup when app lock is enabled. */
class LockActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val root = Ui.screenRoot(this)
        root.addView(Ui.title(this, "Unlock TakaGelo"))
        root.addView(Ui.bodyText(this, "Enter your 6-digit PIN to open the app."))
        val pinInput = Ui.field(
            this, "PIN",
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD,
        )
        root.addView(pinInput)
        root.addView(Ui.button(this, "Unlock") {
            val pin = pinInput.text.toString().trim()
            if (PinLock.verify(this, pin)) {
                startActivity(Intent(this, MainActivity::class.java))
                finish()
            } else {
                Toast.makeText(this, "Wrong PIN", Toast.LENGTH_SHORT).show()
                pinInput.setText("")
            }
        })
    }
}
