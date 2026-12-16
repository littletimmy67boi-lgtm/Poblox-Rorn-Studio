(() => {
  const IdentityMatrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const DefaultWalkSpeed = 16;
  const DefaultJumpPower = 50;
  const ColliderSize = [1.8, 5.0, 1.8];
  const ColliderHalf = [0.9, 2.5, 0.9];
  const SmoothSurfaces = {
    Top: 'Smooth',
    Bottom: 'Smooth',
    Left: 'Smooth',
    Right: 'Smooth',
    Front: 'Smooth',
    Back: 'Smooth'
  };

  let Active = false;
  let Rig = null;
  let ControlledParts = new Set();
  let AllSpawnedItems = [];
  const HeldKeys = new Set();

  let CharPos = [0, 3.8, 0];
  let SpawnPos = [0, 3.8, 0];
  let VelY = 0;
  let YawRad = 0;
  let Grounded = false;
  let AirPeakY = 0;
  let WalkPhase = 0;
  let SwingBlend = 0;
  let JumpArmBlend = 0;
  let JumpLegBlend = 0;
  let JumpArmTargetDeg = 138;
  let LastPlayersWalkSpeed = null;
  let LastPlayersJumpPower = null;

  const CharCollider = {
    Shape: 'Cylinder',
    Size: [...ColliderSize],
    Half: [...ColliderHalf],
    Position: [0, 3.8, 0],
    Matrix: IdentityMatrix,
    Anchored: false,
    CanCollide: true,
    Cluster: null,
    Min: [0, 0, 0],
    Max: [0, 0, 0]
  };

  function RoundValue(Value) {
    const Rounded = Number(Value.toFixed(4));
    return Rounded === 0 ? 0 : Rounded;
  }

  function Add(A, B) {
    return [A[0] + B[0], A[1] + B[1], A[2] + B[2]];
  }

  function Sub(A, B) {
    return [A[0] - B[0], A[1] - B[1], A[2] - B[2]];
  }

  function NormalizeAngle(Angle) {
    let Next = Angle;
    while (Next > Math.PI) {
      Next -= Math.PI * 2;
    }
    while (Next < -Math.PI) {
      Next += Math.PI * 2;
    }
    return Next;
  }

  function MoveTowardAngle(Current, Target, MaxStep) {
    const Delta = NormalizeAngle(Target - Current);
    if (Math.abs(Delta) <= MaxStep) {
      return NormalizeAngle(Target);
    }
    return NormalizeAngle(Current + Math.sign(Delta) * MaxStep);
  }

  function SmoothStep(Value) {
    const Clamped = Math.max(0, Math.min(1, Value));
    return Clamped * Clamped * (3 - 2 * Clamped);
  }

  function HasPoseChanged(Updates) {
    for (const Update of Updates) {
      const Item = Update.Item;
      const Pos = Item.Position;
      if (!Array.isArray(Pos) ||
        Math.abs(Update.Position[0] - Pos[0]) > 1e-4 ||
        Math.abs(Update.Position[1] - Pos[1]) > 1e-4 ||
        Math.abs(Update.Position[2] - Pos[2]) > 1e-4) {
        return true;
      }
      const CurRot = Array.isArray(Item.Rotation) ? Item.Rotation : [0, 0, 0];
      const NextRot = Array.isArray(Update.Rotation) ? Update.Rotation : [0, 0, 0];
      if (Math.abs(NextRot[0] - CurRot[0]) > 1e-4 ||
        Math.abs(NextRot[1] - CurRot[1]) > 1e-4 ||
        Math.abs(NextRot[2] - CurRot[2]) > 1e-4) {
        return true;
      }
    }
    return false;
  }

  function GetNextPlayerName() {
    const Items = window.Explorer?.GetItems?.() ?? [];
    const Used = new Set(
      Items.filter((Item) => Item?.ParentId === 'Players' || Item?.ClassName === 'PlayerModel')
        .map((Item) => Item.Name)
    );
    let Index = 1;
    while (Used.has(`Player${String(Index).padStart(3, '0')}`)) {
      Index += 1;
    }
    return `Player${String(Index).padStart(3, '0')}`;
  }


  function CreatePart(ParentId, Name, Shape, Size, BrickColor, Position) {
    return {
      Id: window.Explorer.GenerateId(Name),
      ParentId,
      Name,
      ClassName: 'BasePart',
      Shape,
      Position: [...Position],
      Size: [...Size],
      BrickColor,
      CanSizePlate: false,
      Lock: false,
      Anchored: false,
      CanCollide: false,
      Transparency: 0,
      Reflectance: 0,
      Mirror: 0,
      SurfaceType: { ...SmoothSurfaces }
    };
  }

  function ComputePoseUpdates(UpdateShadows = false) {
    if (!Rig) {
      return [];
    }
    const GetMatrix = window.PartGeometry?.GetRotationMatrix;
    const TransformVec = window.PartGeometry?.TransformVector;
    if (!GetMatrix || !TransformVec) {
      return [];
    }

    const Players = window.Explorer?.GetPlayers?.();
    const AnimationsEnabled = Players?.AnimationsEnabled !== false;
    const WalkAnimation = Players?.WalkAnimation || 'Animation1';

    const YawDeg = RoundValue(YawRad * 180 / Math.PI);
    const EasedArmBlend = SmoothStep(JumpArmBlend);
    const EasedLegBlend = SmoothStep(JumpLegBlend);

    let LeftLegDeg = 0;
    let RightLegDeg = 0;
    let LeftArmDeg = 0;
    let RightArmDeg = 0;
    let TorsoBob = 0;
    let TorsoRollDeg = 0;

    if (AnimationsEnabled) {
      let SwingMaxDeg = 38;
      let ArmSwingFactor = 0.9;
      if (WalkAnimation === 'Animation2') {
        SwingMaxDeg = 48;
        ArmSwingFactor = 1.1;
        TorsoBob = Grounded ? Math.abs(Math.sin(WalkPhase)) * 0.12 * SwingBlend : 0;
      } else if (WalkAnimation === 'Animation3') {
        SwingMaxDeg = 24;
        ArmSwingFactor = 0.6;
        TorsoRollDeg = RoundValue(Math.sin(WalkPhase) * 3.5 * SwingBlend);
      }

      const WalkSwing = Math.sin(WalkPhase) * SwingMaxDeg * SwingBlend;
      const JumpLegDeg = 14 * EasedLegBlend;
      const JumpArmDeg = JumpArmTargetDeg * EasedArmBlend;
      LeftLegDeg = RoundValue(WalkSwing * (1 - EasedLegBlend) + JumpLegDeg);
      RightLegDeg = RoundValue(-WalkSwing * (1 - EasedLegBlend) - JumpLegDeg);
      LeftArmDeg = RoundValue(-WalkSwing * ArmSwingFactor * (1 - EasedArmBlend) + JumpArmDeg);
      RightArmDeg = RoundValue(WalkSwing * ArmSwingFactor * (1 - EasedArmBlend) + JumpArmDeg);
    }

    const TorsoPos = [
      RoundValue(CharPos[0]),
      RoundValue(CharPos[1] + 0.5 + TorsoBob),
      RoundValue(CharPos[2])
    ];
    const TorsoRot = Math.abs(YawDeg) > 1e-4 || Math.abs(TorsoRollDeg) > 1e-4
      ? [0, YawDeg, TorsoRollDeg]
      : null;
    const TorsoMat = GetMatrix(TorsoRot);

    const HeadPos = Add(TorsoPos, TransformVec(TorsoMat, [0, 1.5, 0])).map(RoundValue);
    const Updates = [
      {
        Item: Rig.Torso,
        Position: TorsoPos,
        Size: [...Rig.Torso.Size],
        Rotation: TorsoRot
      },
      {
        Item: Rig.Head,
        Position: HeadPos,
        Size: [...Rig.Head.Size],
        Rotation: TorsoRot
      }
    ];

    const LimbSpecs = [
      { Item: Rig.LeftArm, TorsoSocket: [-1.5, 0.65, 0], LimbPivot: [0, 0.65, 0], SwingDeg: LeftArmDeg },
      { Item: Rig.RightArm, TorsoSocket: [1.5, 0.65, 0], LimbPivot: [0, 0.65, 0], SwingDeg: RightArmDeg },
      { Item: Rig.LeftLeg, TorsoSocket: [-0.5, -1.15, 0], LimbPivot: [0, 0.85, 0], SwingDeg: LeftLegDeg },
      { Item: Rig.RightLeg, TorsoSocket: [0.5, -1.15, 0], LimbPivot: [0, 0.85, 0], SwingDeg: RightLegDeg }
    ];

    for (const Spec of LimbSpecs) {
      const HasRot = Math.abs(Spec.SwingDeg) > 1e-4 || Math.abs(YawDeg) > 1e-4;
      const LimbRot = HasRot ? [Spec.SwingDeg, YawDeg, 0] : null;
      const LimbMat = GetMatrix(LimbRot);
      const WorldJoint = Add(TorsoPos, TransformVec(TorsoMat, Spec.TorsoSocket));
      const LimbCenter = Sub(WorldJoint, TransformVec(LimbMat, Spec.LimbPivot)).map(RoundValue);
      Updates.push({
        Item: Spec.Item,
        Position: LimbCenter,
        Size: [...Spec.Item.Size],
        Rotation: LimbRot
      });
    }

    if (UpdateShadows && window.Explorer?.UpdateItemTransforms) {
      window.Explorer.UpdateItemTransforms(Updates, true);
    }
    return Updates;
  }

  function SpawnCharacter() {
    DespawnCharacter();
    if (!window.Explorer?.IsPlaceOpen?.()) {
      return null;
    }

    const PlayerName = GetNextPlayerName();
    const PlayerId = window.Explorer.GenerateId(PlayerName);
    const EditorEye = window.Render?.GetCameraEye?.();
    const EditorYaw = window.Render?.GetCameraYaw?.();
    const SpawnX = Array.isArray(EditorEye) && Number.isFinite(EditorEye[0])
      ? RoundValue(EditorEye[0])
      : 0;
    const SpawnY = Array.isArray(EditorEye) && Number.isFinite(EditorEye[1])
      ? RoundValue(EditorEye[1])
      : 3.8;
    const SpawnZ = Array.isArray(EditorEye) && Number.isFinite(EditorEye[2])
      ? RoundValue(EditorEye[2])
      : 0;
    CharPos = [SpawnX, SpawnY, SpawnZ];
    SpawnPos = [...CharPos];
    VelY = 0;
    YawRad = Number.isFinite(EditorYaw) ? NormalizeAngle(EditorYaw) : 0;
    Grounded = false;
    AirPeakY = CharPos[1];
    WalkPhase = 0;
    SwingBlend = 0;
    JumpArmBlend = 0;
    JumpLegBlend = 0;
    JumpArmTargetDeg = 138;
    HeldKeys.clear();

    const Players = window.Explorer?.GetPlayers?.();
    const InitialWalkSpeed = Number.isFinite(Players?.WalkSpeed) && Players.WalkSpeed >= 0
      ? Players.WalkSpeed
      : DefaultWalkSpeed;
    const InitialJumpPower = Number.isFinite(Players?.JumpPower) && Players.JumpPower >= 0
      ? Players.JumpPower
      : DefaultJumpPower;
    LastPlayersWalkSpeed = InitialWalkSpeed;
    LastPlayersJumpPower = InitialJumpPower;

    const TorsoY = CharPos[1] + 0.5;
    const PlayerModel = {
      Id: PlayerId,
      ParentId: 'Players',
      Name: PlayerName,
      ClassName: 'PlayerModel'
    };
    const Head = CreatePart(PlayerId, 'Head', 'Block', [1, 1, 1], 'Gold', [SpawnX, TorsoY + 1.5, SpawnZ]);
    Head.Face = 'Smile';
    const Torso = CreatePart(PlayerId, 'Torso', 'Block', [2, 2, 1], 'Ocean', [SpawnX, TorsoY, SpawnZ]);
    const LeftArm = CreatePart(PlayerId, 'Left Arm', 'Block', [1, 2, 1], 'Gold', [SpawnX - 1.5, TorsoY, SpawnZ]);
    const RightArm = CreatePart(PlayerId, 'Right Arm', 'Block', [1, 2, 1], 'Gold', [SpawnX + 1.5, TorsoY, SpawnZ]);
    const LeftLeg = CreatePart(PlayerId, 'Left Leg', 'Block', [1, 2, 1], 'Grime', [SpawnX - 0.5, TorsoY - 2.0, SpawnZ]);
    const RightLeg = CreatePart(PlayerId, 'Right Leg', 'Block', [1, 2, 1], 'Grime', [SpawnX + 0.5, TorsoY - 2.0, SpawnZ]);
    const Controller = {
      Id: window.Explorer.GenerateId('PlayerCharacterController'),
      ParentId: PlayerId,
      Name: 'PlayerCharacterController',
      ClassName: 'PlayerCharacterController',
      WalkSpeed: InitialWalkSpeed,
      JumpPower: InitialJumpPower
    };

    Rig = {
      Model: PlayerModel,
      Head,
      Torso,
      LeftArm,
      RightArm,
      LeftLeg,
      RightLeg,
      Controller
    };
    ControlledParts = new Set([Head, Torso, LeftArm, RightArm, LeftLeg, RightLeg]);
    AllSpawnedItems = [PlayerModel, Head, Torso, LeftArm, RightArm, LeftLeg, RightLeg, Controller];
    Active = true;

    window.Explorer.InsertRuntimeItems(AllSpawnedItems, ['Game', 'Players', PlayerId]);
    const Updates = ComputePoseUpdates(false);
    if (Updates.length > 0) {
      window.Explorer.UpdateItemTransforms(Updates, true);
    }
    window.Render?.EnterCharacterCamera?.(Head);
    const Canvas = document.querySelector('.RenderCanvas');
    Canvas?.focus?.({ preventScroll: true });
    return Rig;
  }

  function DespawnCharacter() {
    const WasActive = Active;
    const ToRemove = AllSpawnedItems;
    Active = false;
    Rig = null;
    ControlledParts = new Set();
    AllSpawnedItems = [];
    HeldKeys.clear();
    VelY = 0;
    Grounded = false;
    AirPeakY = 0;
    window.Sound?.Stop?.('Walk');
    if (WasActive) {
      window.Render?.ExitCharacterCamera?.();
      if (ToRemove.length > 0 && window.Explorer?.IsPlaceOpen?.()) {
        window.Explorer.RemoveRuntimeItems(ToRemove);
      }
    }
  }

  function EnsureBodyBounds(Body) {
    if (!Body.Min || !Body.Max) {
      const Bounds = window.Collision.ComputeAABB(Body);
      Body.Min = Bounds.Min;
      Body.Max = Bounds.Max;
    }
  }

  function SyncColliderBounds() {
    CharCollider.Position[0] = CharPos[0];
    CharCollider.Position[1] = CharPos[1];
    CharCollider.Position[2] = CharPos[2];
    const Bounds = window.Collision.ComputeAABB(CharCollider);
    CharCollider.Min = Bounds.Min;
    CharCollider.Max = Bounds.Max;
  }

  function Step(DeltaSeconds, WorldBodies = []) {
    if (!Active || !Rig || DeltaSeconds <= 0) {
      return;
    }

    const WalkSpeed = Number.isFinite(Rig.Controller?.WalkSpeed) && Rig.Controller.WalkSpeed >= 0
      ? Rig.Controller.WalkSpeed
      : DefaultWalkSpeed;
    const JumpPower = Number.isFinite(Rig.Controller?.JumpPower) && Rig.Controller.JumpPower >= 0
      ? Rig.Controller.JumpPower
      : DefaultJumpPower;
    const GravityAccel = window.Gravity?.GetAcceleration?.() ?? window.Gravity?.Acceleration ?? 196.2;

    const CamYaw = window.Render?.GetCameraYaw?.() ?? 0;
    const Fwd = (HeldKeys.has('w') ? 1 : 0) - (HeldKeys.has('s') ? 1 : 0);
    const Strafe = (HeldKeys.has('d') ? 1 : 0) - (HeldKeys.has('a') ? 1 : 0);

    const CamFwdX = -Math.sin(CamYaw);
    const CamFwdZ = -Math.cos(CamYaw);
    const CamRightX = Math.cos(CamYaw);
    const CamRightZ = -Math.sin(CamYaw);

    let DirX = CamFwdX * Fwd + CamRightX * Strafe;
    let DirZ = CamFwdZ * Fwd + CamRightZ * Strafe;
    const DirLen = Math.hypot(DirX, DirZ);
    if (DirLen > 1e-6) {
      DirX /= DirLen;
      DirZ /= DirLen;
    } else {
      DirX = 0;
      DirZ = 0;
    }

    const MoveVx = DirX * WalkSpeed;
    const MoveVz = DirZ * WalkSpeed;
    const IsMovingHoriz = DirLen > 1e-4 && WalkSpeed > 0;
    const IsFirstPerson = Boolean(window.Render?.IsFirstPerson?.());

    if (IsFirstPerson) {
      YawRad = NormalizeAngle(CamYaw);
    } else if (IsMovingHoriz) {
      const TargetYaw = Math.atan2(-DirX, -DirZ);
      YawRad = MoveTowardAngle(YawRad, TargetYaw, 18 * DeltaSeconds);
    }

    const WasGrounded = Grounded;
    if (Grounded && HeldKeys.has(' ')) {
      VelY = JumpPower;
      Grounded = false;
      AirPeakY = CharPos[1];
      window.Sound?.Play?.('Jump');
    }

    const Obstacles = [];
    for (const Body of WorldBodies) {
      if (!Body || !Body.CanCollide || ControlledParts.has(Body.Item)) {
        continue;
      }
      EnsureBodyBounds(Body);
      Obstacles.push(Body);
    }

    const StepCount = 6;
    const SubDt = DeltaSeconds / StepCount;
    let GroundedThisFrame = false;

    for (let StepIndex = 0; StepIndex < StepCount; StepIndex += 1) {
      VelY -= GravityAccel * SubDt;
      CharPos[0] += MoveVx * SubDt;
      CharPos[1] += VelY * SubDt;
      CharPos[2] += MoveVz * SubDt;

      if (window.Collision?.DetectContact && Obstacles.length > 0) {
        for (let Pass = 0; Pass < 2; Pass += 1) {
          SyncColliderBounds();
          for (const Body of Obstacles) {
            const Contact = window.Collision.DetectContact(Body, CharCollider);
            if (!Contact || Contact.Depth <= 0) {
              continue;
            }
            const Normal = Contact.Normal;
            if (Math.abs(Normal[1]) < 0.55 && Body.Max) {
              const FeetY = CharPos[1] - ColliderHalf[1];
              const StepHeight = Body.Max[1] - FeetY;
              if (StepHeight > 0 && StepHeight <= 1.5 && VelY <= 12) {
                const PrevY = CharPos[1];
                CharPos[1] += StepHeight + 0.005;
                SyncColliderBounds();
                const BlockedHead = Obstacles.some((Other) => {
                  if (Other === Body) {
                    return false;
                  }
                  const HeadHit = window.Collision.DetectContact(Other, CharCollider);
                  return Boolean(HeadHit && HeadHit.Depth > 0.01 && HeadHit.Normal[1] <= -0.55);
                });
                if (!BlockedHead) {
                  VelY = Math.max(0, VelY);
                  GroundedThisFrame = true;
                  continue;
                }
                CharPos[1] = PrevY;
                SyncColliderBounds();
              }
            }

            CharPos[0] += Normal[0] * Contact.Depth;
            CharPos[1] += Normal[1] * Contact.Depth;
            CharPos[2] += Normal[2] * Contact.Depth;

            if (Normal[1] >= 0.55) {
              GroundedThisFrame = true;
              if (VelY < 0) {
                VelY = 0;
              }
            } else if (Normal[1] <= -0.55 && VelY > 0) {
              VelY = 0;
            }

            if (!Body.Anchored && Math.abs(Normal[1]) < 0.55) {
              const Dyn = Body.Cluster || Body;
              window.Collision.WakeBody?.(Body);
              Dyn.Velocity[0] -= Normal[0] * 6;
              Dyn.Velocity[2] -= Normal[2] * 6;
            }
            SyncColliderBounds();
          }
        }
      }
    }

    Grounded = GroundedThisFrame;

    let VoidReset = false;
    if (CharPos[1] < -150) {
      CharPos = [...SpawnPos];
      VelY = 0;
      Grounded = false;
      AirPeakY = CharPos[1];
      VoidReset = true;
    }

    if (!VoidReset) {
      if (!Grounded) {
        AirPeakY = Math.max(AirPeakY, CharPos[1]);
      } else {
        if (!WasGrounded && (AirPeakY - CharPos[1]) > 4) {
          window.Sound?.Play?.('Land');
        }
        AirPeakY = CharPos[1];
      }
    }

    if (Grounded && IsMovingHoriz) {
      window.Sound?.PlayLoop?.('Walk');
      WalkPhase += WalkSpeed * 0.5 * DeltaSeconds;
      SwingBlend = Math.min(1, SwingBlend + DeltaSeconds * 12);
    } else {
      window.Sound?.Stop?.('Walk');
      SwingBlend = Math.max(0, SwingBlend - DeltaSeconds * 12);
      if (SwingBlend <= 0.01) {
        WalkPhase = 0;
      }
    }

    if (!Grounded) {
      JumpArmBlend = Math.min(1, JumpArmBlend + DeltaSeconds * 11);
      JumpLegBlend = Math.min(1, JumpLegBlend + DeltaSeconds * 12);
      const FallFactor = VelY < 0 ? Math.min(1, -VelY / 50) : 0;
      const TargetAirDeg = 138 - 30 * FallFactor;
      const AirFollow = 1 - Math.exp(-8 * DeltaSeconds);
      JumpArmTargetDeg += (TargetAirDeg - JumpArmTargetDeg) * AirFollow;
    } else {
      JumpLegBlend = Math.max(0, JumpLegBlend - DeltaSeconds * 8.5);
      JumpArmBlend = Math.max(0, JumpArmBlend - DeltaSeconds * 3.8);
      if (JumpArmBlend <= 0.001) {
        JumpArmTargetDeg = 138;
      }
    }

    const Updates = ComputePoseUpdates(false);
    if (Updates.length > 0 && HasPoseChanged(Updates) && window.Explorer?.UpdateItemTransforms) {
      window.Explorer.UpdateItemTransforms(Updates, true);
    }
    window.Render?.SyncCharacterCamera?.();
  }

  function SetKey(Key, Down) {
    const Normalized = Key === ' ' ? ' ' : String(Key || '').toLowerCase();
    if (Down) {
      HeldKeys.add(Normalized);
    } else {
      HeldKeys.delete(Normalized);
    }
  }

  function ClearInput() {
    HeldKeys.clear();
  }

  function SyncFromPlayers(Players) {
    if (!Players) {
      return;
    }
    const NextWalkSpeed = Number.isFinite(Players.WalkSpeed) && Players.WalkSpeed >= 0
      ? Players.WalkSpeed
      : DefaultWalkSpeed;
    const NextJumpPower = Number.isFinite(Players.JumpPower) && Players.JumpPower >= 0
      ? Players.JumpPower
      : DefaultJumpPower;
    if (Rig?.Controller) {
      if (NextWalkSpeed !== LastPlayersWalkSpeed) {
        Rig.Controller.WalkSpeed = NextWalkSpeed;
      }
      if (NextJumpPower !== LastPlayersJumpPower) {
        Rig.Controller.JumpPower = NextJumpPower;
      }
    }
    LastPlayersWalkSpeed = NextWalkSpeed;
    LastPlayersJumpPower = NextJumpPower;
  }

  document.addEventListener('StudioPlayStateChanged', (Event) => {
    if (Event.detail?.Playing && Event.detail?.Mode === 'character') {
      SpawnCharacter();
    } else {
      DespawnCharacter();
    }
  });

  document.addEventListener('PlaceClosed', DespawnCharacter);

  window.PlayerCharacterController = {
    IsActive: () => Active && Boolean(Rig),
    IsControlledPart: (Item) => ControlledParts.has(Item),
    ShouldHidePart: (Item) =>
      Active && Boolean(window.Render?.IsFirstPerson?.()) && ControlledParts.has(Item),
    GetHead: () => Rig?.Head || null,
    GetModel: () => Rig?.Model || null,
    GetControllerItem: () => Rig?.Controller || null,
    SetKey,
    ClearInput,
    Step,
    SpawnCharacter,
    DespawnCharacter,
    SyncFromPlayers
  };
})();
