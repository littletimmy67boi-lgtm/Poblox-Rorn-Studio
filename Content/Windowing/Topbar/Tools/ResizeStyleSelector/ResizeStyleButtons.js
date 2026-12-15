(() => {
  const UndoStack = [];
  const RedoStack = [];
  let UndoButton;
  let RedoButton;
  let Status;
  let Busy = false;
  let HistoryVersion = 0;
  let ActiveGroup = null;

  function UpdateButtons() {
    if (UndoButton) {
      UndoButton.disabled = Busy || UndoStack.length === 0;
      RedoButton.disabled = Busy || RedoStack.length === 0;
    }
  }

  function Clone(Snapshot) {
    return JSON.parse(JSON.stringify(Snapshot));
  }

  function Record(Snapshot, GroupKey = null) {
    if (!Snapshot) {
      return;
    }
    const Group = typeof GroupKey === 'string' && GroupKey ? GroupKey : null;
    if (!Group || ActiveGroup !== Group) {
      UndoStack.push({ Snapshot: Clone(Snapshot), GroupKey: Group });
    }
    ActiveGroup = Group;
    RedoStack.length = 0;
    if (Status) {
      Status.textContent = '';
    }
    UpdateButtons();
  }

  async function Apply(Source, Destination, Action) {
    if (Busy || Source.length === 0) {
      return;
    }

    const TargetEntry = Source.pop();
    const Version = HistoryVersion;
    ActiveGroup = null;
    Busy = true;
    UpdateButtons();
    try {
      const CurrentScene = window.Explorer.SnapshotScene();
      await window.Explorer.RestoreScene(TargetEntry.Snapshot);
      if (Version === HistoryVersion) {
        Destination.push({ Snapshot: CurrentScene, GroupKey: null });
      }
      if (Status) {
        Status.textContent = '';
      }
    } catch (Err) {
      if (Version === HistoryVersion) {
        Source.push(TargetEntry);
      }
      if (Status) {
        Status.textContent = `Unable to ${Action}: ${
          Err instanceof Error ? Err.message : String(Err)
        }`;
      }
      console.error(`Unable to ${Action} scene change.`, Err);
    } finally {
      Busy = false;
      UpdateButtons();
    }
  }

  function Undo() {
    return Apply(UndoStack, RedoStack, 'undo');
  }

  function Redo() {
    return Apply(RedoStack, UndoStack, 'redo');
  }

  function Clear() {
    HistoryVersion += 1;
    ActiveGroup = null;
    UndoStack.length = 0;
    RedoStack.length = 0;
    if (Status) {
      Status.textContent = '';
    }
    UpdateButtons();
  }

  function CreateIcon(Direction) {
    const Svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    Svg.setAttribute('viewBox', '0 0 18 18');
    Svg.setAttribute('aria-hidden', 'true');
    Svg.setAttribute('focusable', 'false');

    const Path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    Path.setAttribute(
      'd',
      Direction === 'undo'
        ? 'M6 3.5 2.5 7 6 10.5M3 7h7a4 4 0 0 1 0 8'
        : 'm12 3.5 3.5 3.5-3.5 3.5M15 7h-7a4 4 0 0 0 0 8'
    );
    Path.setAttribute('fill', 'none');
    Path.setAttribute('stroke', 'currentColor');
    Path.setAttribute('stroke-width', '1.6');
    Path.setAttribute('stroke-linecap', 'round');
    Path.setAttribute('stroke-linejoin', 'round');
    Svg.append(Path);
    return Svg;
  }

  function HandleKeyDown(Event) {
    if ((!Event.ctrlKey && !Event.metaKey) || Event.altKey) {
      return;
    }

    const Target = Event.target;
    if (Target instanceof Element &&
      Target.closest('input, textarea, select, [contenteditable="true"]')) {
      return;
    }

    const Key = Event.key.toLowerCase();
    const IsUndo = Key === 'z' && !Event.shiftKey;
    const IsRedo = (Key === 'y' && !Event.shiftKey) || (Key === 'z' && Event.shiftKey);
    if (IsUndo && UndoStack.length > 0) {
      Event.preventDefault();
      Undo();
    } else if (IsRedo && RedoStack.length > 0) {
      Event.preventDefault();
      Redo();
    }
  }

  function Load(Container) {
    const Controls = document.createElement('div');
    Controls.className = 'UndoControls';

    UndoButton = document.createElement('button');
    UndoButton.className = 'UndoButton';
    UndoButton.type = 'button';
    UndoButton.setAttribute('aria-label', 'Undo');
    UndoButton.title = 'Undo (Ctrl+Z / Cmd+Z)';
    UndoButton.append(CreateIcon('undo'));
    UndoButton.disabled = true;
    UndoButton.addEventListener('click', Undo);

    RedoButton = document.createElement('button');
    RedoButton.className = 'UndoButton';
    RedoButton.type = 'button';
    RedoButton.setAttribute('aria-label', 'Redo');
    RedoButton.title = 'Redo (Ctrl+Y / Cmd+Shift+Z)';
    RedoButton.append(CreateIcon('redo'));
    RedoButton.disabled = true;
    RedoButton.addEventListener('click', Redo);

    Status = document.createElement('span');
    Status.className = 'UndoStatus';
    Status.setAttribute('role', 'status');
    Status.setAttribute('aria-live', 'polite');

    Controls.append(UndoButton, RedoButton, Status);
    Container.append(Controls);
    document.addEventListener('keydown', HandleKeyDown);
    UpdateButtons();
  }

  window.Undo = { Load, Record, Undo, Redo, Clear };
})();