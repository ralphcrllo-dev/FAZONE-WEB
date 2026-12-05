# FA Zone prototype notes

## Routes (hash based, no extra dependency)
`#/` home · `#/book` · `#/payment` · `#/success` · `#/dashboard` · `#/directory` · `#/contact`

## Replace the sample details
All business details live in `src/config.ts`:
- address, phone, hours, Google Maps link and embed, landmarks, parking, transport
- Instagram and TikTok links (hidden until you add them)
- coach name shown on the confirmation page

Program prices, time slots and payment methods live in `src/data.ts`.
Payment account numbers in `src/data.ts` are samples.

## Notes
- Payment is a prototype: nothing is charged.
- The contact form opens the visitor's email app with the message filled in.
- `public/manifest.webmanifest` and the icons let phones "Add to Home Screen" as an app.
