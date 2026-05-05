const SUPABASE_URL = "buraya_supabase_url";
const SUPABASE_ANON_KEY = "buraya_supabase_anon_key";
const API_URL = "http://localhost:3000"; // deploy sonrası değişecek

async function signUp(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ email, password }),
  });
  return res.json();
}

async function signIn(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ email, password }),
  });
  return res.json();
}

async function checkPro(user_id) {
  const res = await fetch(`${API_URL}/api/check-pro`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id }),
  });
  return res.json();
}

async function saveSession(session) {
  await chrome.storage.local.set({ rlSession: session });
}

async function getSession() {
  const result = await chrome.storage.local.get("rlSession");
  return result.rlSession ?? null;
}

async function signOut() {
  await chrome.storage.local.remove("rlSession");
}