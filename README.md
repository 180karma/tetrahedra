# Tetrahedria Chronicles

A single-file WebGL2 voxel sandbox: smooth marching-cubes terrain you can dig and build, procedural biomes, plants, trees and rocks, rivers and seas, a botanical encyclopedia, and a day/night cycle.

## Play

Open `index.html` in a modern browser (desktop or mobile). There is nothing to build or install.

## Highlights

- Smooth terrain (Astroneer-style) with far-view LOD rings and occlusion culling
- Procedural biomes, plant and tree species, bushes, vines, flower patches and coral
- Rocks of every size, including giant crags on mountainsides; all of them can be dug through
- Rivers, lakes, waterfalls and the sea; dig beside a river and its water runs into your channel, down slopes and over edges as new waterfalls
- Botanical encyclopedia of the species you find, plus mineral surveying
- Settings for rock collision and showing rock hitboxes, and an option to erase all saved data (or open the page with `?reset`)

Progress and settings are saved in the browser's local storage.

## Hosted version (AWS + Stripe)

The online build requires an account. Players get 48 hours free from sign-up, then a one-time A$10 unlock through Stripe Checkout.

- `aws/template.yaml` is the CloudFormation stack (`tetrahedra`, region `ap-southeast-2`): Cognito sign-up/sign-in, a DynamoDB table of players (trial start, paid flag), Lambda functions behind an HTTP API (`/api/me`, `/api/checkout`, `/api/stripe/webhook`), and a private S3 bucket served through CloudFront.
- `aws/site/index.html` is the landing page served at `/`: sign-in, unlock, and the four story episodes. `aws/site/favicon.svg` is the loading-crest favicon. `aws/site/hero.png` is the landing illustration. The game (`index.html`) is uploaded to `/play/index.html`, along with `aws/site/play/access.json` and the `sounds/` folder the films use.
- Everything under `/play/*` needs CloudFront signed cookies. `/api/me` only issues them while the trial is running (expiring when it ends) or after payment, so the game can't be loaded directly once the trial is over. During the trial the save and load controls are hidden. When the 48 hours end, trial world progress is removed from the browser's local storage.
- Payment is granted only by the Stripe webhook (`checkout.session.completed` / `checkout.session.async_payment_succeeded`), never by the success page.
- Stripe keys live in the Secrets Manager secret `tetrahedra/stripe` as `{"secretKey":"...","webhookSecret":"whsec_..."}`. Use a restricted key with write access to Checkout Sessions only.
- The site is served at https://tetrahedria.org (`www.` redirects to it). The stack parameters `DomainName`, `CertificateArn` (ACM, us-east-1) and `HostedZoneId` wire up the custom domain; leave `DomainName` empty to use the plain CloudFront address.
- Legal pages live in `aws/site/legal/` (served at `/legal/`). Sign-up requires agreeing to the Terms and Privacy Policy and confirming the player is 13 or older; the accepted version is stored on the player record (`tosVersion`, `tosAcceptedAt`). When the terms change, bump `TOS_VERSION` in the sign-in page and the `MeFunction` environment.
- Checkout enables Stripe Tax (`automatic_tax`, tax code `txcd_10201003`, tax-inclusive price) and requires terms consent, including the EU/UK 14-day withdrawal waiver. Stripe Tax only collects in jurisdictions with an active registration under Dashboard > Tax > Locations.
- Fonts are self-hosted from `fonts/` (deployed to `/fonts/` and `/play/fonts/`) so no visitor data goes to Google Fonts.
- To change the price or trial length, update the stack parameters `PriceAmount`, `PriceCurrency`, `PriceLabel` and `TrialHours`.
