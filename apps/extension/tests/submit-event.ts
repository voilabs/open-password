/**
 * A submit event the way a browser reports it. happy-dom wraps forms in a proxy but puts the
 * unwrapped object in event.target, so the two are not identical there.
 */
export function submitForm(form: HTMLElement): void {
  const event = new Event('submit', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'target', { value: form });
  form.dispatchEvent(event);
}
