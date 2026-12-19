(() => {
  const Categories = [
    { Name: 'Shapes', Items: ['Block', 'Ball', 'Cylinder', 'Wedge'] },
    { Name: 'Gameplay', Items: ['SpawnLocation', 'Seat', 'Flag'] },
    { Name: 'Appearance', Items: ['Image2D'] },
    { Name: 'Camera', Items: ['DCamera'] },
    { Name: 'Joints and Forces', Items: ['RotateV', 'RotateM', 'LinearBodyVelocity', 'AngularBodyVelocity', 'Glue', 'Snap'] }
  ];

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
    for (const Category of Categories) {
      const Section = document.createElement('div');
      Section.className = 'AddPartsSection';

      const Header = document.createElement('button');
      Header.className = 'AddPartsSectionHeader';
      Header.type = 'button';
      Header.setAttribute('aria-expanded', 'true');
      const Arrow = document.createElement('span');
      Arrow.className = 'AddPartsSectionArrow';
      Arrow.setAttribute('aria-hidden', 'true');
      Arrow.textContent = 'v';
      const Title = document.createElement('span');
      Title.textContent = Category.Name;
      Header.append(Arrow, Title);

      const Body = document.createElement('div');
      Body.className = 'AddPartsSectionBody';
      Header.addEventListener('click', () => {
        const Collapsed = Body.hidden;
        Body.hidden = !Collapsed;
        Header.setAttribute('aria-expanded', String(Collapsed));
        Arrow.textContent = Collapsed ? 'v' : '>';
      });

      for (const Shape of Category.Items) {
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
        Body.append(Button);
      }

      Section.append(Header, Body);
      List.append(Section);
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
