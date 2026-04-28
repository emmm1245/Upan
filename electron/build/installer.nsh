; 这个文件用于定制 Upan Windows 安装器的安装目录规范化逻辑。
!ifndef BUILD_UNINSTALLER
  !include LogicLib.nsh
  !include FileFunc.nsh

  Function upanEnsureInstallDirLeaf
    Push $0
    Push $1

  upan_trim_trailing_slash:
    StrCpy $0 "$INSTDIR" "" -1
    ${If} $0 == "\"
      StrLen $1 "$INSTDIR"
      ${If} $1 > 3
        StrCpy $INSTDIR "$INSTDIR" -1
        Goto upan_trim_trailing_slash
      ${EndIf}
    ${EndIf}

    ${GetFileName} "$INSTDIR" $0
    StrCmp "$0" "${APP_FILENAME}" upan_done 0

    StrCpy $0 "$INSTDIR" "" -1
    ${If} $0 == "\"
      StrCpy $INSTDIR "$INSTDIR${APP_FILENAME}"
    ${Else}
      StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
    ${EndIf}

  upan_done:
    Pop $1
    Pop $0
  FunctionEnd

  Function .onVerifyInstDir
    Call upanEnsureInstallDirLeaf
  FunctionEnd
!endif
