package com.takagelo.nativeapp.ui.manage

import java.io.OutputStream
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets

/**
 * গুগেল ড্রাইভ v3 REST API-এর জন্য ন্যুনতম ক্লায়েন্ট (শুধুমাত্র Android SDK)।
 * সমস্ত নেটওয়ার্ক কল ব্যাকগ্রাউন্ড থ্রেড থেকে কল করতে হবে।
 */
object DriveClient {

    private const val BASE = "https://www.googleapis.com/drive/v3/files"
    private const val UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
    private const val BACKUP_FOLDER_NAME = "TakaGelo Backup"
    private const val BACKUP_FILE_NAME = "takagelo-backup.json"
    private const val CRLF = "\r\n"

    private fun errorBody(conn: HttpURLConnection): String {
        return try {
            conn.errorStream.use { `is` -> `is`.readBytes().toString(StandardCharsets.UTF_8) }
        } catch (e: Exception) { "" }
    }

    private fun authorizedFetch(method: String, urlString: String, accessToken: String, body: ByteArray? = null,
                                 extraHeaders: Map<String, String> = emptyMap()): String {
        val url = URL(urlString)
        val conn = url.openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.setRequestProperty("Authorization", "Bearer $accessToken")
        conn.setRequestProperty("Accept", "application/json")
        extraHeaders.forEach { (k, v) -> conn.setRequestProperty(k, v) }
        conn.connectTimeout = 30_000
        conn.readTimeout = 30_000

        if (body != null) {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            conn.setRequestProperty("Content-Length", body.size.toString())
            conn.outputStream.use { out -> out.write(body) }
        }

        val code = conn.responseCode
        val response = if (code in 200 until 300) {
            conn.inputStream.use { `is` -> `is`.readBytes().toString(StandardCharsets.UTF_8) }
        } else {
            val err = errorBody(conn)
            throw RuntimeException("Google Drive API error ($code): $err")
        }
        conn.disconnect()
        return response
    }

    private fun multipart(method: String, urlString: String, accessToken: String, metadata: String, content: String): String {
        val boundary = "takagelo-drive-sync-boundary"
        val conn = URL(urlString).openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.setRequestProperty("Authorization", "Bearer $accessToken")
        conn.setRequestProperty("Content-Type", "multipart/related; boundary=$boundary")
        conn.connectTimeout = 30_000
        conn.readTimeout = 60_000
        conn.doOutput = true

        val body = buildMultipartBody(boundary, metadata, content)
        conn.setRequestProperty("Content-Length", body.size.toString())
        conn.outputStream.use { out -> out.write(body) }

        val code = conn.responseCode
        val response = if (code in 200 until 300) {
            conn.inputStream.use { `is` -> `is`.readBytes().toString(StandardCharsets.UTF_8) }
        } else {
            val err = errorBody(conn)
            throw RuntimeException("Google Drive upload error ($code): $err")
        }
        conn.disconnect()
        return response
    }

    private fun buildMultipartBody(boundary: String, metadata: String, content: String): ByteArray {
        val baos = java.io.ByteArrayOutputStream()
        val writer = OutputStreamWriter(baos, StandardCharsets.UTF_8)
        writer.write("--$boundary$CRLF")
        writer.write("Content-Type: application/json; charset=UTF-8$CRLF$CRLF")
        writer.write(metadata)
        writer.write("$CRLF--$boundary$CRLF")
        writer.write("Content-Type: application/json; charset=UTF-8$CRLF$CRLF")
        writer.write(content)
        writer.write("$CRLF--$boundary--$CRLF")
        writer.flush()
        return baos.toByteArray()
    }

    fun findOrCreateBackupFolder(accessToken: String): String {
        val query = java.net.URLEncoder.encode(
            "mimeType = 'application/vnd.google-apps.folder' and name = '$BACKUP_FOLDER_NAME' and trashed = false",
            StandardCharsets.UTF_8.toString()
        )
        val url = "$BASE?spaces=drive&q=$query&fields=files(id,name)"
        val response = authorizedFetch("GET", url, accessToken)
        val existing = parseFirstFileId(response)
        if (existing != null) return existing

        val createBody = """{"name":"$BACKUP_FOLDER_NAME","mimeType":"application/vnd.google-apps.folder"}"""
        val createResp = authorizedFetch("POST", "$BASE?fields=id", accessToken, createBody.toByteArray(StandardCharsets.UTF_8))
        return parseFileId(createResp) ?: throw RuntimeException("Backup folder তৈরি করতে পারলাম না: $createResp")
    }

    fun findSyncFile(accessToken: String, folderId: String): String? {
        val query = java.net.URLEncoder.encode(
            "name = '$BACKUP_FILE_NAME' and '$folderId' in parents and trashed = false",
            StandardCharsets.UTF_8.toString()
        )
        val url = "$BASE?spaces=drive&q=$query&fields=files(id,name,modifiedTime)"
        val response = authorizedFetch("GET", url, accessToken)
        return parseFirstFileId(response)
    }

    fun downloadFile(accessToken: String, fileId: String): String {
        val url = "$BASE/$fileId?alt=media"
        return authorizedFetch("GET", url, accessToken)
    }

    /** existingFileId null হলে POST (নতুন ফাইল), না হলে PATCH (আপডেট)। */
    fun uploadSyncFile(accessToken: String, existingFileId: String?, folderId: String, content: String) {
        val metadata = if (existingFileId == null) {
            """{"name":"$BACKUP_FILE_NAME","parents":["$folderId"]}"""
        } else {
            """{"name":"$BACKUP_FILE_NAME"}"""
        }
        val method = if (existingFileId == null) "POST" else "PATCH"
        val url = if (existingFileId == null) "$UPLOAD?uploadType=multipart" else "$UPLOAD/$existingFileId?uploadType=multipart"
        multipart(method, url, accessToken, metadata, content)
    }

    private fun parseFirstFileId(response: String): String? {
        val filesIdx = response.indexOf("\"files\"")
        if (filesIdx < 0) return null
        val idIdx = response.indexOf("\"id\"", filesIdx)
        if (idIdx < 0) return null
        val start = response.indexOf('"', idIdx + 5) + 1
        val end = response.indexOf('"', start)
        return if (start > 0 && end > start) response.substring(start, end) else null
    }

    private fun parseFileId(response: String): String? {
        val idIdx = response.indexOf("\"id\"")
        if (idIdx < 0) return null
        val start = response.indexOf('"', idIdx + 5) + 1
        val end = response.indexOf('"', start)
        return if (start > 0 && end > start) response.substring(start, end) else null
    }
}
