// Sign-in page: sends the password, then opens the bot's pages.
const said = document.getElementById('said')!;
const form = document.getElementById('form') as HTMLFormElement;

form.onsubmit = async event => {
  event.preventDefault();
  const password = (document.getElementById('password') as HTMLInputElement).value;
  try {
    const response = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    if (response.ok) location.href = '/';
    else said.textContent = ((await response.json()) as { error: string }).error;
  } catch {
    said.textContent = 'No connection. Please try again.';
  }
};

export {};
