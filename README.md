# Manish Dharshan · Portfolio

A scroll-driven journey through seven galaxies, built with Three.js and Vite.

- Every scroll snaps to the next world; the camera flies there with a warp effect.
- Any tap sends a ripple across the whole screen (shader post-process); the résumé button sends a bigger wave with haptic feedback (Vibration API on Android, native switch haptic on iOS 18+).
- Adaptive resolution keeps the frame rate up on phones.

```bash
npm install
npm run dev
npm run build
```

Put `Manish_Dharshan_Resume.pdf` in `public/` before building.
