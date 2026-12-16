(() => {
  const Choices = ['Block', 'Ball', 'Cylinder', 'Wedge', 'RotateV', 'RotateM', 'Glue', 'Snap', 'Flag'];

  function Load(Win) {
    const Container = document.createElement('div');
    Container.className = 'AddParts';

    const List = document.createElement('div');
    List.className = 'ExplorerList AddPartsList';
    List.setAttribute('role', 'list');
    List.setAttribute('aria-label', 'Available parts');

    const Status = document.createElement('p');
    Status.className = 'AddPartsStatus';
    Container.append(List, Status);

    const Buttons = [];
    let PlaceIsOpen = false;
    for (const Shape of Choices) {
      const Button = document.createElement('button');
      Button.className = 'ExplorerItem AddPartsItem';
      Button.type = 'button';
      const Label = document.createElement('span');
      Label.className = 'ExplorerLabel';
      Label.textContent = Shape;
      if (window.ClassIcons) {
        Button.append(window.ClassIcons.Create(Shape), Label);
      } else {
        Button.append(Label);
      }
      Button.disabled = true;
      Button.addEventListener('click', async () => {
        for (const Choice of Buttons) {
          Choice.disabled = true;
        }
        Status.dataset.state = 'saving';
        Status.textContent = `Adding ${Shape}...`;

        try {
          const Item = await window.Explorer.AddItem(Shape);
          window.Sound.Play('SprayPart');
          Status.dataset.state = 'saved';
          Status.textContent = `${Item.Name} added`;
        } catch (Err) {
          console.error(`Unable to add ${Shape}.`, Err);
          Status.dataset.state = 'error';
          Status.textContent = `Unable to add ${Shape}: ${
            Err instanceof Error ? Err.message : String(Err)
          }`;
        } finally {
          for (const Choice of Buttons) {
            Choice.disabled = !PlaceIsOpen;
          }
        }
      });
      Buttons.push(Button);
      List.append(Button);
    }

    document.addEventListener('PlaceLoaded', () => {
      PlaceIsOpen = true;
      for (const Button of Buttons) {
        Button.disabled = false;
      }
      Status.textContent = '';
      delete Status.dataset.state;
    });
    document.addEventListener('PlaceClosed', () => {
      PlaceIsOpen = false;
      for (const Button of Buttons) {
        Button.disabled = true;
      }
      Status.textContent = 'No place is open';
      delete Status.dataset.state;
    });

    Win.SetContent(Container);
  }

  window.AddParts = { Load };
})();
