# MyShifts unified native app

Initial Expo / React Native workspace for the single MyShifts product.

## Current stage
- Native app scaffold and unified visual identity.
- Role-aware employee and manager entry experiences.
- Shared design tokens.
- Existing Netlify v1 API and current web PWAs remain untouched.
- Dashboard numbers are explicitly sample preview values; no production data is read or written.

## Next stages
1. Type-safe client for existing Netlify API; map current account and employee authentication.
2. Safe account/membership migration without invalidating existing phone + PIN logins.
3. Employee, supervisor, manager and owner screens preserving all current capabilities.
4. Server-enforced role permissions and shared tested pay calculations.
5. Offline storage and queued sync; then native push notifications.
6. Arabic/RTL, accessibility, privacy, account deletion, store assets and release builds.

Install dependencies in this directory and run npm start with an Expo-compatible Node LTS environment. Validate SDK-compatible versions with Expo before creating store builds.
