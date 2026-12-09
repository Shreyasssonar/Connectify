import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    clerkId: {
      type: String,
      required: true,
      unique: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
      match: [/^[a-z0-9_]{3,30}$/, "Username must be 3-30 lowercase alphanumeric or underscore characters"],
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    profilePic: {
      type: String,
      default: "",
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 200,
      default: "",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isDiscoverable: {
      type: Boolean,
      default: true,
    },
    searchableByEmail: {
      type: Boolean,
      default: true,
    },
    searchableByUsername: {
      type: Boolean,
      default: true,
    },
    blockedUsers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
  },
  { timestamps: true },
);

userSchema.index({ isDiscoverable: 1, isActive: 1 });
userSchema.index({ fullName: "text", username: "text" });

const User = mongoose.model("User", userSchema);

export default User;
