# Firebase setup (Google sign-in + saved profiles)

1. Create a project at https://console.firebase.google.com/.
2. Add a Web App and copy its config into `public/config.js`.
3. In **Authentication → Sign-in method**, enable **Google**.
4. In **Authentication → Settings → Authorized domains**, add your deployed domain and `localhost`.
5. Create a **Firestore Database** (production mode).
6. In **Project settings → Service accounts**, generate a private key.
7. Put the entire downloaded JSON into `.env` as a single line named `FIREBASE_SERVICE_ACCOUNT_JSON`.
8. Never put the service-account key in `public/`, Git, or a client-side file.

Firestore rules (the server uses Firebase Admin, which bypasses client rules):
```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /players/{uid} {
      allow read: if request.auth != null && request.auth.uid == uid;
      allow write: if false;
    }
  }
}
```

For local testing, copy `public/config.example.js` to `public/config.js` and fill in the web config.
