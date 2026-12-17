package com.petrolpumpapp

import android.app.DownloadManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

class ReceiptFileModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val CHANNEL_ID = "fuelpoint_receipt_downloads"
        private const val CHANNEL_NAME = "Receipt Downloads"
    }

    override fun getName(): String = "ReceiptFileModule"

    @ReactMethod
    fun saveAndNotifyReceipt(
        sourcePath: String,
        fileName: String,
        title: String,
        body: String,
        promise: Promise
    ) {
        try {
            val cleanSourcePath = sourcePath.removePrefix("file://")
            val sourceFile = File(cleanSourcePath)
            if (!sourceFile.exists()) {
                promise.reject("FILE_NOT_FOUND", "Source PDF does not exist: $cleanSourcePath")
                return
            }

            val contentUri: Uri
            val savedPath: String
            var actualFileName = fileName

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val resolver = reactApplicationContext.contentResolver
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                    put(MediaStore.Downloads.MIME_TYPE, "application/pdf")
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }

                val insertedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("Failed to create MediaStore Downloads entry")

                try {
                    resolver.openOutputStream(insertedUri)?.use { outStream ->
                        FileInputStream(sourceFile).use { inStream ->
                            inStream.copyTo(outStream)
                        }
                    } ?: throw IllegalStateException("Failed to open output stream for $insertedUri")

                    val updateValues = ContentValues().apply {
                        put(MediaStore.Downloads.IS_PENDING, 0)
                    }
                    resolver.update(insertedUri, updateValues, null, null)
                } catch (e: Exception) {
                    resolver.delete(insertedUri, null, null)
                    throw e
                }

                resolver.query(
                    insertedUri,
                    arrayOf(MediaStore.Downloads.DISPLAY_NAME),
                    null,
                    null,
                    null
                )?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val nameIdx = cursor.getColumnIndex(MediaStore.Downloads.DISPLAY_NAME)
                        if (nameIdx >= 0) {
                            cursor.getString(nameIdx)?.let { queriedName ->
                                if (queriedName.isNotBlank()) {
                                    actualFileName = queriedName
                                }
                            }
                        }
                    }
                }

                contentUri = insertedUri
                savedPath = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    actualFileName
                ).absolutePath
            } else {
                val downloadsDir =
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                if (!downloadsDir.exists()) {
                    downloadsDir.mkdirs()
                }
                val destFile = File(downloadsDir, fileName)
                if (sourceFile.canonicalPath != destFile.canonicalPath) {
                    FileInputStream(sourceFile).use { inStream ->
                        FileOutputStream(destFile).use { outStream ->
                            inStream.copyTo(outStream)
                        }
                    }
                }
                MediaScannerConnection.scanFile(
                    reactApplicationContext,
                    arrayOf(destFile.absolutePath),
                    arrayOf("application/pdf"),
                    null
                )
                contentUri = FileProvider.getUriForFile(
                    reactApplicationContext,
                    "${reactApplicationContext.packageName}.receipt.fileprovider",
                    destFile
                )
                savedPath = destFile.absolutePath
            }

            try {
                val cacheCanonical = reactApplicationContext.cacheDir.canonicalPath
                if (sourceFile.canonicalPath.startsWith(cacheCanonical)) {
                    sourceFile.delete()
                }
            } catch (_: Exception) {
                // Best-effort temp cleanup
            }

            postDownloadNotification(contentUri, title, body)

            val result = Arguments.createMap().apply {
                putString("uri", contentUri.toString())
                putString("filePath", savedPath)
                putString("fileName", actualFileName)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("SAVE_RECEIPT_ERROR", e.message ?: "Failed to save receipt PDF", e)
        }
    }

    @ReactMethod
    fun openPdf(uriOrPath: String, promise: Promise) {
        try {
            val uri: Uri = if (uriOrPath.startsWith("content://")) {
                Uri.parse(uriOrPath)
            } else {
                val cleanPath = uriOrPath.removePrefix("file://")
                val file = File(cleanPath)
                if (!file.exists()) {
                    promise.reject("FILE_NOT_FOUND", "PDF file not found: $cleanPath")
                    return
                }
                FileProvider.getUriForFile(
                    reactApplicationContext,
                    "${reactApplicationContext.packageName}.receipt.fileprovider",
                    file
                )
            }

            val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/pdf")
                addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or
                        Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP
                )
            }

            val targetIntent =
                if (reactApplicationContext.packageManager.resolveActivity(viewIntent, 0) != null) {
                    viewIntent
                } else {
                    Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                }

            reactApplicationContext.startActivity(targetIntent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OPEN_PDF_ERROR", e.message ?: "Failed to open receipt PDF", e)
        }
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = reactApplicationContext.getSystemService(Context.NOTIFICATION_SERVICE)
                as? NotificationManager ?: return
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Notifications for downloaded fuel receipt PDFs"
            }
            manager.createNotificationChannel(channel)
        }
    }

    private fun postDownloadNotification(contentUri: Uri, title: String, body: String) {
        ensureNotificationChannel()

        val notificationId = (System.currentTimeMillis() and 0x7FFFFFFFL).toInt()
        val viewIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(contentUri, "application/pdf")
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP
            )
        }

        val targetIntent =
            if (reactApplicationContext.packageManager.resolveActivity(viewIntent, 0) != null) {
                viewIntent
            } else {
                Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            }

        val pendingIntent = PendingIntent.getActivity(
            reactApplicationContext,
            notificationId,
            targetIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(reactApplicationContext, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification_petrolpump)
            .setColor(ContextCompat.getColor(reactApplicationContext, R.color.notification_accent))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        try {
            NotificationManagerCompat.from(reactApplicationContext).notify(notificationId, notification)
        } catch (_: SecurityException) {
            // Notifications disabled or POST_NOTIFICATIONS not granted; saving still succeeded
        }
    }
}
