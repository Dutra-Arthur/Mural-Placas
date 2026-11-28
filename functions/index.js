const { beforeUserCreated, HttpsError } = require("firebase-functions/v2/identity");

const ADMIN_EMAIL = "arthurdutracl@gmail.com";

exports.restrictAccountCreation = beforeUserCreated(
  { region: "us-central1" },
  (event) => {
    const email = event.data?.email?.toLowerCase();
    if (email !== ADMIN_EMAIL) {
      throw new HttpsError(
        "permission-denied",
        "O cadastro está restrito à conta administrativa autorizada."
      );
    }
  }
);