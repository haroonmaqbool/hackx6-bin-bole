// Signs the operator in, then goes back to the page they wanted. Only pages of this site.
const field = (id) => document.getElementById(id);
const wanted = new URLSearchParams(location.search).get('next') ?? '';
const next = /^\/[\w-][\w./-]*$/.test(wanted) ? wanted : '/operator.html';

field('login').onsubmit = async (event) => {
  event.preventDefault();
  field('enter').disabled = true;
  field('problem').textContent = '';
  const body = JSON.stringify({ email: field('email').value, password: field('password').value });
  try {
    const response = await fetch('/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    if (response.ok) return location.replace(next);
    field('problem').textContent = (await response.json()).error;
  } catch {
    field('problem').textContent = 'No connection. Try again.';
  }
  field('password').value = '';
  field('enter').disabled = false;
};
