// export const API_URL =
//   process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";



// "same-origin" means the API is on the same address as this page (behind Nginx), so URLs are relative.
// Anything else is a full address, like http://localhost:5000 in development.
const configured = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000';
export const API_URL = configured === 'same-origin' ? '' : configured;