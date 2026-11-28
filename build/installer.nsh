; Página del asistente: elegir si se crea el icono del escritorio.
; Electron-builder ya crea el acceso directo (createDesktopShortcut: true); aquí se borra si el usuario lo desmarca.
; En las actualizaciones (silenciosas) la página no se muestra, así que no cambia nada.
!include nsDialogs.nsh
!include LogicLib.nsh

!ifndef BUILD_UNINSTALLER
  Var chkEscritorio
  Var sinEscritorio ; vacío = crear el icono

  !macro customPageAfterChangeDir
    Page custom paginaAccesos paginaAccesosSalir

    Function paginaAccesos
      ${If} ${isUpdated}
        Abort
      ${EndIf}
      !insertmacro MUI_HEADER_TEXT "Accesos directos" "Elige dónde quieres encontrar Facto."
      nsDialogs::Create 1018
      Pop $0
      ${If} $0 == error
        Abort
      ${EndIf}
      ${NSD_CreateCheckbox} 0 0 100% 12u "Crear un icono de Facto en el escritorio"
      Pop $chkEscritorio
      ${If} $sinEscritorio != "1"
        ${NSD_Check} $chkEscritorio
      ${EndIf}
      nsDialogs::Show
    FunctionEnd

    Function paginaAccesosSalir
      ${NSD_GetState} $chkEscritorio $0
      ${If} $0 == ${BST_CHECKED}
        StrCpy $sinEscritorio ""
      ${Else}
        StrCpy $sinEscritorio "1"
      ${EndIf}
    FunctionEnd
  !macroend

  !macro customInstall
    ${If} $sinEscritorio == "1"
      Delete "$newDesktopLink"
    ${EndIf}
  !macroend
!endif
