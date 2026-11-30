import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    googleId: {
      type: String,
      required: true,
      unique: true
    },

    name: {
      type: String,
      required: true
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true
    },

    profilePicture: {
      type: String
    },

    provider: {
      type: String,
      default: "google"
    },

    // null until the user picks one on first sign-in
    role: {
      type: String,
      enum: ["student", "teacher", "institution_admin"],
      default: null
    },

    // Set for teachers who joined via an institution invite, and for institution admins
    institutionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Institution",
      default: null
    }
  },
  {
    timestamps: true
  }
);

const User = mongoose.model("User", userSchema);

export default User;
