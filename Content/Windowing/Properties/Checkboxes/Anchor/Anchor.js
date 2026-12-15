.WindowProperties {
  flex: 1 1 50%;
  width: 100%;
  min-height: 0;
  height: auto;
}

.WindowProperties .WindowContent {
  overflow: auto;
}

.PropertiesPanel {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px;
  font-size: 16px;
  container-type: inline-size;
}

.PropertiesPanel[hidden] {
  display: none;
}

.PropertiesSelection,
.PropertiesRow,
.PropertiesFormFactor {
  display: flex;
  min-height: 28px;
  align-items: stretch;
  box-sizing: border-box;
  border: 1px solid #929292;
  background: #cecece;
}

.PropertiesSelection {
  align-items: center;
  padding: 2px 8px;
}

.PropertiesRow {
  gap: 4px;
  border: 0;
  background: transparent;
}

.PropertiesBrickColorRow {
  display: flex;
  min-height: 28px;
  gap: 4px;
}

.PropertiesBrickColorRow[hidden] {
  display: none;
}

@container (max-width: 260px) {
  .PropertiesBrickColorRow {
    flex-wrap: wrap;
  }

  .PropertiesBrickColorRow > .PropertiesLabel {
    flex: 0 0 100%;
  }

  .PropertiesBrickColorRow .BrickColorPicker {
    flex: 1 1 auto;
    width: 100%;
  }

  .PropertiesBrickColorRow .BrickColorValue {
    min-width: 0;
  }
}

.PropertiesRow[hidden],
.PropertiesToggleRow[hidden] {
  display: none;
}

.PropertiesLabel,
.PropertiesValue {
  display: flex;
  min-width: 0;
  align-items: center;
  box-sizing: border-box;
  padding: 2px 8px;
  border: 1px solid #929292;
}

.PropertiesLabel {
  flex: 0 0 auto;
  background: #cecece;
}

.PropertiesValue {
  flex: 1 1 auto;
  overflow: hidden;
  background: #cecece;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.PropertiesPanel input.PropertiesValue {
  width: 0;
  min-height: 28px;
  font: inherit;
}

.PropertiesPanel input.PropertiesValue:disabled {
  color: #333;
  opacity: 1;
}

.PropertiesPanel input.PropertiesNoSelect {
  -webkit-user-select: none;
  user-select: none;
  pointer-events: none;
}

.PropertiesPanel input.PropertiesValue[aria-invalid="true"] {
  outline: 1px solid #b00000;
}

.PropertiesFormFactor {
  position: relative;
  align-self: flex-start;
  gap: 4px;
  border: 0;
  background: transparent;
}

.BrickColorPicker {
  --brick-color-swatch-width: 30px;
  position: relative;
  display: flex;
  flex: 1 1 auto;
  gap: 4px;
  min-width: 0;
}

.BrickColorValue,
.BrickColorSwatch {
  box-sizing: border-box;
  min-height: 28px;
  border: 1px solid #929292;
  background: #cecece;
  color: #111;
  font: inherit;
}

.BrickColorValue {
  flex: 1 1 126px;
  min-width: 126px;
  overflow: hidden;
  padding: 2px 8px;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.BrickColorSwatch {
  flex: 0 0 var(--brick-color-swatch-width);
  width: var(--brick-color-swatch-width);
  padding: 0;
}

.BrickColorMenu {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 50;
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  box-sizing: border-box;
  width: 260px;
  max-width: calc(100vw - 12px);
  height: 206px;
  min-height: 0;
  max-height: 206px;
  gap: 4px;
  padding: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid #777;
  background: #cecece;
  box-shadow: 0 1px 3px rgb(0 0 0 / 20%);
}

.BrickColorMenu[hidden] {
  display: none;
}

.BrickColorOption {
  box-sizing: border-box;
  width: 38px;
  height: 36px;
  padding: 0;
  border: 1px solid #777;
}

.PropertiesToggleRow {
  display: flex;
  min-height: 28px;
  align-items: center;
  gap: 4px;
}

.PropertiesToggleRow .PropertiesLabel {
  min-width: 82px;
  min-height: 28px;
}

.PropertiesToggle {
  width: 20px;
  height: 20px;
  margin: 0;
  accent-color: #3b82f6;
}

.PropertiesTargetButton {
  flex: 0 0 auto;
  min-width: 34px;
  min-height: 28px;
  padding: 2px 8px;
  border: 1px solid #929292;
  background: #e5e5e5;
  color: #111;
  font: inherit;
}

.PropertiesTargetButton:hover {
  background: #d3d3d3;
}

.PropertiesTargetButton[data-picking="true"] {
  border-color: #3b82f6;
  background: #c5dcf5;
}

.PropertiesFormFactor[hidden],
.PropertiesSurfaceList[hidden] {
  display: none;
}

.PropertiesSurfaceList {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.PropertiesSurfaceSideBox {
  flex: 0 0 auto;
  box-sizing: border-box;
  width: 82px;
  min-height: 28px;
  padding: 2px 8px;
  border: 1px solid #929292;
  background: #cecece;
  color: #111;
  font: inherit;
}

.PropertiesSaveStatus {
  min-height: 16px;
  overflow-wrap: anywhere;
  font-size: 12px;
}

.PropertiesSaveStatus[data-state="error"] {
  color: #b00000;
}