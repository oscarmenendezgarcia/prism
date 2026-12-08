/** Apart, so that tests can replace it: jsdom has no navigation. */
export function reloadPage() {
    window.location.reload();
}
