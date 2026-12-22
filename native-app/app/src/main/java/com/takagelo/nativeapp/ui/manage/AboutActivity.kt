package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.widget.TextView
import com.takagelo.framework.Ui

/**
 * About স্ক্রিন — versió, লাইসেন্স, তৃতীয় পক্ষের নোটিস (নেটিভে শুধু Kotlin stdlib আছে)।
 */
class AboutActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        Ui.installTopBar(this, "About")

        val root = Ui.screenRoot(this)

        val versionName = try {
            packageManager.getPackageInfo(packageName, 0).versionName ?: "0.1.4"
        } catch (e: PackageManager.NameNotFoundException) {
            "0.1.4"
        }

        root.addView(Ui.label(this, "অ্যাপ"))
        root.addView(Ui.bodyText(this, "TakaGelo Native"))

        root.addView(Ui.label(this, "версион"))
        root.addView(Ui.bodyText(this, versionName))

        root.addView(Ui.label(this, "লাইসেন্স"))
        root.addView(Ui.bodyText(this, "টাকাগেলো নেটিভ — மு�த்தি সোর্স। শুধুমাত্র Android SDK + Kotlin stdlib ব্যবহার করে তৈরি, কোনো তৃতীয় পক্ষের লাইব্রেরি নেই।"))

        root.addView(Ui.label(this, "তৃতীয় পক্ষের লাইব্রেরি"))
        root.addView(Ui.bodyText(this, "কোনো তৃতীয় পক্ষের লাইব্রেরি ব্যবহার করা হয়নি। শুধুমাত্র Kotlin stdlib 2.2.10 এবং Android framework API।"))

        root.addView(Ui.label(this, "টাকাগেলো ওয়েব"))
        root.addView(Ui.bodyText(this, "https://github.com/mahamudulhasaankhan/TakaGelo"))

        root.addView(Ui.label(this, "ডেভেলপার"))
        root.addView(Ui.bodyText(this, "মাহমুদুল হাসান খান"))

        root.addView(Ui.button(this, "বন্ধ") { finish() })
    }
}