# Firebase Migration Guide

## Overview

## Installation Steps

### 1. Install Firebase SDK

Navigate to your frontend directory and install Firebase:

```bash
cd frontend
npm install firebase
```

### 2. Enable/Access Firebase Services
https://console.firebase.google.com/u/0/project/studybuddy-auth-ebd35/overview
In your Firebase Console (https://console.firebase.google.com):

**Option B: Keep for backward compatibility** but they won't be used by the frontend.

### 4. Test the Application

```bash
# Terminal 1: Start backend (for calendar features)
cd backend
npm start

# Terminal 2: Start frontend
cd frontend
npm run dev
```

## How It Works Now

### Sign Up Flow

1. User enters email and password in the frontend
2. Frontend calls `signUpUser(email, password)` from `authService.js`
3. Firebase creates the user account with hashed password
4. Frontend creates user profile in Firestore with classes/availability
5. User is automatically signed in

### Sign In Flow

1. User enters email and password
2. Frontend calls `signInUser(email, password)` from `authService.js`
3. Firebase validates credentials securely
4. User profile is loaded from Firestore
5. User sees their dashboard

### Sign Out Flow

1. User clicks sign out
2. Frontend calls `signOutUser()` from `authService.js`
3. Firebase clears authentication state
4. User returns to sign-in screen

## Data Structure

### Firebase Authentication
- Stores: email, hashed password, user ID (UID)
- Managed automatically by Firebase

### Cloud Firestore (users collection)
```javascript
{
  "users": {
    "<userId>": {
      "email": "dewidm22@wfu.edu",
      "classes": ["MTH121", "BEM329"],
      "availability": [
        { "day": "Mon", "start": "15:00", "end": "16:00" }
      ],
      "name": "Donovan DeWitt",
      "major": "Computer Science",
      "bio": "Love studying with others",
      "createdAt": "2025-12-02T14:20:00.000Z",
      "updatedAt": "2025-12-02T14:20:00.000Z"
    }
  }
}
```

## Migration Notes

### Issue: "Firebase not installed"
**Solution:** Run `npm install firebase` in the frontend directory

### Issue: "Auth domain not authorized"
**Solution:** In Firebase Console → Authentication → Settings → Authorized domains, add `localhost`

### Issue: "Firestore permission denied"
**Solution:** Check Firestore Rules allow authenticated users to read/write their own data

### Issue: "Missing dependencies"
**Solution:**
```bash
cd frontend
npm install firebase
```

## Benefits of This Migration

✅ **Security**: Passwords are hashed and never stored in plain text  
✅ **Scalability**: Firebase handles millions of users automatically  
✅ **Built-in Features**: Password reset, email verification, etc.  
✅ **No Server Required**: Authentication works without your backend  
✅ **Industry Standard**: Firebase is used by major companies worldwide  

## Additional Features You Can Add

Firebase provides many features you can easily integrate:

1. **Password Reset**: Use `sendPasswordResetEmail()` from Firebase Auth
2. **Email Verification**: Require users to verify their email
3. **Social Login**: Add Google, Facebook, etc. sign-in
4. **Real-time Updates**: Use Firestore's real-time listeners
5. **Offline Support**: Firestore caches data for offline access

## Need Help?

- [Firebase Documentation](https://firebase.google.com/docs)
- [Firebase Authentication Guide](https://firebase.google.com/docs/auth)
- [Cloud Firestore Guide](https://firebase.google.com/docs/firestore)

---

**🎉 Your app is now more secure with Firebase!**
