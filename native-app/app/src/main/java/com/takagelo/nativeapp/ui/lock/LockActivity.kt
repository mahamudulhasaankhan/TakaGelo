package com.takagelo.nativeapp.ui.lock

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.Toast
import com.takagelo.nativeapp.MainActivity
import com.takagelo.framework.Ui

/** PIN unlock screen shown at startup when app lock is enabled. */
class LockActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val root = Ui.screenRoot(this)
        root.addView(Ui.title(this, "Unlock TakaGelo"))
        root.addView(Ui.bodyText(this, "Enter your 6-digit PIN to open the app."))

        // বায়োমেট্রিক অথেনটিকেশন (উপলব্ধ থাকলে)
        val bio = BiometricAuth.create(this)
        if (bio != null && bio.isAvailable && bio.isEnrolled()) {
            root.addView(Ui.bodyText(this, "অথবা আঙুলের ছাপ / ফেস আইডি ব্যবহার করুন।"))
            root.addView(Ui.button(this, "Biometric unlock") {
                bio.authenticate(this, onSuccess = {
                    startActivity(Intent(this, MainActivity::class.java))
                    finish()
                }, onError = { err ->
                    Toast.makeText(this, "Biometric failed: $err", Toast.LENGTH_SHORT).show()
                })
            })
            root.addView(com.takagelo.framework.TkList.divider(this))
        }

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
