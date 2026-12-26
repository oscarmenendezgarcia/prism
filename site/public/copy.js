// The Copy button of each command. Without a clipboard to write to, it leaves the command selected.
for (const button of document.querySelectorAll('.cmd button')) {
  const command = button.previousElementSibling;
  const status = document.querySelector('[role=status]');
  const say = (text) => {
    button.textContent = status.textContent = text;
    clearTimeout(button.timer);
    button.timer = setTimeout(() => {
      button.textContent = 'Copy';
      status.textContent = '';
    }, 1600);
  };
  const select = () => {
    getSelection().selectAllChildren(command);
    say(document.execCommand('copy') ? 'Copied' : 'Selected');
  };
  button.addEventListener('click', () => {
    if (!navigator.clipboard) return select();
    navigator.clipboard.writeText(command.textContent).then(() => say('Copied'), select);
  });
}
