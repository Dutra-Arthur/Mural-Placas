# Firebase security setup

The application and Firebase rules authorize one verified administrator email:
`arthurdutracl@gmail.com`. If the project administrator uses a different address,
change the allowlist consistently in `firebase.js`, `firestore.rules`,
`storage.rules`, and `functions/index.js` before deployment.

## One-time Firebase configuration

1. Upgrade the project to Firebase Authentication with Identity Platform. The
   account-creation blocking function requires this upgrade.
2. In Firebase Authentication, provision the administrator account with the
   allowlisted email and verify that email address. Public self-registration is
   disabled in the application and blocked by the deployed function for every
   other address.
3. Enable Firebase Storage for the project.
4. From the project root, install and deploy the blocking function and rules:

   ```powershell
   Push-Location functions
   npm ci
   Pop-Location
   firebase deploy --only functions,firestore:rules,storage
   ```

   Firebase may require the Blaze billing plan to deploy Cloud Functions. Review
   the plan and expected usage in the Firebase Console.

## Existing images

After Storage is enabled and its rules are deployed, sign in with the verified
administrator account and open `home.html`. Choose **Migrar imagens antigas**
to copy existing `data:image/...` values into Storage and replace them with
download URLs in Firestore. The migration is explicit and reports how many
images succeeded or failed. New image uploads go directly to Storage; Firestore
stores only the URL.

Firestore reads and Storage file reads remain public because the public mural
displays these records and images; Storage object listing is restricted to the
administrator. Firestore writes, uploads, and deletions require the verified
allowlisted administrator. Review consent and institutional policy before
publishing names and photographs.
