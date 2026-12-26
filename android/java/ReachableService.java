package io.github.harrshdesigns.lanchess;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.IBinder;

/** Keeps the app from being put to sleep in the background, so a friend's challenge still arrives. */
public class ReachableService extends Service {
  static Notification notification(Context context, String channel, int importance, String title, String body) {
    context.getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(channel, channel, importance));
    PendingIntent open = PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    return new Notification.Builder(context, channel).setSmallIcon(R.drawable.notify).setContentTitle(title).setContentText(body)
        .setContentIntent(open).setAutoCancel(true).build();
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int id) {
    try {
      startForeground(1, notification(this, "Waiting for challenges", NotificationManager.IMPORTANCE_LOW,
          "Knightly", "Waiting, so friends can reach your game or challenge you."));
    } catch (Exception e) {
      stopSelf();
    }
    return START_NOT_STICKY;
  }

  /** Swiped away from the recent apps: the game is gone, so stop waiting. */
  @Override
  public void onTaskRemoved(Intent rootIntent) {
    stopSelf();
  }

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }
}
