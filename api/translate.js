// Vercel serverless function: translates one word, using its sentence as context,
// through the Google Apps Script in google-script/Code.gs.
// Needs GOOGLE_SCRIPT_URL and GOOGLE_SCRIPT_SECRET in Vercel > Settings > Environment
// Variables. Never name them VITE_..., because that would put them in the public site code.

const LANG = /^[a-z]{2}$/;

async function isSignedIn(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return false;
  const r = await fetch(`${process.env.VITE_SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: process.env.VITE_SUPABASE_ANON_KEY },
  });
  return r.ok;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const { word, sentence = '', from = 'de', to = 'en' } = req.body || {};
  if (
    typeof word !== 'string' || !word.trim() || word.length > 100 ||
    typeof sentence !== 'string' || !LANG.test(from) || !LANG.test(to)
  ) {
    return res.status(400).json({ error: 'Invalid input' });
  }

  for (const name of ['GOOGLE_SCRIPT_URL', 'GOOGLE_SCRIPT_SECRET', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
    if (!process.env[name]) return res.status(503).json({ error: `${name} is not set` });
  }

  try {
    if (!(await isSignedIn(req))) return res.status(401).json({ error: 'Sign in required' });

    const r = await fetch(process.env.GOOGLE_SCRIPT_URL, {
      method: 'POST',
      body: JSON.stringify({
        secret: process.env.GOOGLE_SCRIPT_SECRET,
        word: word.trim(),
        sentence: sentence.trim().slice(0, 1000),
        from,
        to,
      }),
    });
    const data = await r.json();

    if (!data.translation) {
      console.error('Google script error', data.error);
      return res.status(502).json({ error: 'Translation service failed' });
    }
    return res.status(200).json({ translation: data.translation });
  } catch (err) {
    console.error('translate failed', err);
    return res.status(500).json({ error: 'Server error' });
  }
}
