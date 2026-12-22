package com.takagelo.nativeapp.ui.widget

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.location.Location
import android.location.LocationManager
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.takagelo.framework.TkTheme
import com.takagelo.framework.Ui

/**
 * মানচিত্র/লোকেশন পিকার — শুধুমাত্র Android Framework LocationManager।
 * কোনো তৃতীয় পক্ষের মানচিত্র SDK (Google Maps 등을) ব্যবহার করা হয়নি।
 *
 * ব্যবহার:
 *   MapLocationPicker.show(activity) { latitude, longitude ->
   *       // ব্যবহারকারী বেছে নেওয়া লোকেশন
   *   }
 *
 * এটি বর্তমান GPS লোকেশন পাওয়া যায় এবং ইউজার ম্যানুয়ালি ল্যাঙ্গিটিউড/লন্ডিটিউড লিখতে পারবেন।
 */
object MapLocationPicker {

    fun show(
        activity: Activity,
        onSelect: (latitude: Double, longitude: Double) -> Unit
    ) {
        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Ui.dp(activity, 16), Ui.dp(activity, 16), Ui.dp(activity, 16), Ui.dp(activity, 16))
        }

        root.addView(TextView(activity).apply {
            text = "লোকেশন বেছে নিন"
            textSize = 18f
            setTypeface(android.graphics.Typeface.DEFAULT_BOLD)
            setTextColor(TkTheme.textPrimary(activity))
            setPadding(0, 0, 0, Ui.dp(activity, 16))
        })

        // বর্তমান GPS লোকেশন বাটন
        val currentBtn = Button(activity).apply {
            text = "বর্তমান লোকেশন ব্যবহার করুন"
            textSize = 15f
            setTextColor(android.graphics.Color.WHITE)
            setBackgroundResource(com.takagelo.framework.R.drawable.button_primary)
            setPadding(Ui.dp(activity, 16), Ui.dp(activity, 8), Ui.dp(activity, 16), Ui.dp(activity, 8))
        }
        root.addView(currentBtn)

        // ম্যানুয়াল ইনপুট
        root.addView(TextView(activity).apply {
            text = "ল্যাঙ্গিটিউড / লন্ডিটিউড লিখুন"
            textSize = 14f
            setTextColor(TkTheme.textSecondary(activity))
            setPadding(0, Ui.dp(activity, 12), 0, Ui.dp(activity, 4))
        })

        val latInput = android.widget.EditText(activity).apply {
            hint = "ল্যাঙ্গিটিউড (যেমন: 23.8103)"
            inputType = android.text.InputType.TYPE_CLASS_NUMBER or android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL
            setPadding(Ui.dp(activity, 12), Ui.dp(activity, 8), Ui.dp(activity, 12), Ui.dp(activity, 8))
            textSize = 14f
        }
        root.addView(latInput)

        val lonInput = android.widget.EditText(activity).apply {
            hint = "লন্ডিটিউড (যেমন: 90.4125)"
            inputType = android.text.InputType.TYPE_CLASS_NUMBER or android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL
            setPadding(Ui.dp(activity, 12), Ui.dp(activity, 8), Ui.dp(activity, 12), Ui.dp(activity, 8))
            textSize = 14f
        }
        root.addView(lonInput)

        // বর্তমান লোকেশন ফেচ করা
        currentBtn.setOnClickListener {
            val locationManager = activity.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            var location: Location? = null
            try {
                if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                    location = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                }
                if (location == null && locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                    location = locationManager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
                }
            } catch (e: SecurityException) {
                // ইন্টারনেট/লোকেশন পারমিশন নেই
            }
            if (location != null) {
                latInput.setText(location.latitude.toString())
                lonInput.setText(location.longitude.toString())
                Toast.makeText(activity, "বর্তমান লোকেশন পাওয়া গেছে", Toast.LENGTH_SHORT).show()
            } else {
                Toast.makeText(activity, "লোকেশন পাওয়া যায়নি। ম্যানুয়ালি লিখুন।", Toast.LENGTH_SHORT).show()
            }
        }

        // সাবমিট বাটন
        val submitBtn = Button(activity).apply {
            text = "নিশ্চিত করুন"
            textSize = 15f
            setTextColor(android.graphics.Color.WHITE)
            setBackgroundResource(com.takagelo.framework.R.drawable.button_primary)
            setPadding(Ui.dp(activity, 16), Ui.dp(activity, 8), Ui.dp(activity, 16), Ui.dp(activity, 8))
        }
        root.addView(submitBtn)

        val dialog = com.takagelo.framework.TkSheet.show(activity, root)

        submitBtn.setOnClickListener {
            val latText = latInput.text.toString().trim()
            val lonText = lonInput.text.toString().trim()
            if (latText.isEmpty() || lonText.isEmpty()) {
                Toast.makeText(activity, "ল্যাঙ্গিটিউড ও লন্ডিটিউড উভয়ই দিয়ে দিন", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            val lat = latText.toDoubleOrNull()
            val lon = lonText.toDoubleOrNull()
            if (lat == null || lon == null) {
                Toast.makeText(activity, "সঠিক ল্যাঙ্গিটিউড / লন্ডিটিউড লিখুন", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
                Toast.makeText(activity, "সঠিক রেঞ্জের ভেতর লিখুন", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            dialog.dismiss()
            onSelect(lat, lon)
        }
    }
}