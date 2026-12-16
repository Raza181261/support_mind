import { startFakeGoogle } from '../tests/helpers/fakeGoogle';

if (process.env.NODE_ENV === 'production') {
  throw new Error('The fake Google server is for automated tests only');
}

startFakeGoogle({ port: Number(process.env.FAKE_GOOGLE_PORT) || 5002 }).then((fake) => {
  console.log(`Fake Google listening on ${fake.origin}`);
});