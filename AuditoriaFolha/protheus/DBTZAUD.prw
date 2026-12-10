#Include "Protheus.ch"
#Include "FileIO.ch"

/*
 * DBTZAUD - Pacote para a Auditoria de Folha (dbtz.com.br/AuditoriaFolha)
 *
 * Exporta em lote as tabelas da folha (SRA, SRB, SRC, SRD, SRR, SRV, SR8, SR3, SRF)
 * em CSV, um arquivo por tabela, e junta tudo num ZIP com um manifest.json.
 *
 * Formato dos CSVs:
 *   - cabecalho com o nome do campo (RA_MAT, RD_VALOR...)
 *   - separador ";" e aspas so quando necessario
 *   - numeros com ponto decimal e sem separador de milhar
 *   - datas AAAAMMDD (como gravadas no banco)
 *   - combos com o codigo gravado (ex.: RD_TIPO2 = "C")
 *   - texto na codificacao do ambiente (ANSI/CP1252); o auditor detecta
 *
 * Somente leitura: a rotina so executa SELECT. Nao grava nada nas tabelas do sistema.
 *
 * Acessos do usuario (Configurador): a exportacao entrega so o que o usuario que gera
 * o pacote pode ver no sistema.
 *   - Filiais: as permitidas ao usuario (fValidFil do SIGAGPE).
 *   - Funcionarios: a restricao de acesso do usuario para a SRA (ChkRH), aplicada
 *     tambem as tabelas filhas (SRB, SRC, SRD, SRR, SR8, SR3, SRF) pela matricula.
 *   - Campos: fica de fora o campo com nivel (X3_NIVEL) acima do nivel do usuario e,
 *     com a LGPD ativa, o dado pessoal/sensivel a que o usuario nao tem acesso.
 *   - Sem usuario identificado (job sem login), a rotina nao exporta.
 *   O manifest.json registra o usuario e o que ficou de fora.
 *
 * Uso:
 *   - Menu: U_DBTZAUD   (tela de parametros; o ZIP e copiado para a pasta escolhida)
 *   - Job/Schedule: U_DBTZAUDJ  (ver a funcao; o ZIP fica em \dbtz_aud\ no servidor)
 *
 * Janela de dados: da competencia de dezembro do ano anterior a "competencia de"
 * ate a "competencia ate". Cobre a comparacao com o mes anterior (inclusive janeiro),
 * a 1a parcela do 13o paga no ano, as ferias do mes anterior e as rescisoes do ano.
 */

#Define DBTZ_VERSAO   "1.1.0"
#Define DBTZ_FORMATO  "dbtz-auditoria-folha"
#Define DBTZ_PASTA    "\dbtz_aud\"
#Define DBTZ_BUFFER   500

// Posicoes do array de acessos do usuario (fAcessos)
#Define AC_USER   1
#Define AC_NOME   2
#Define AC_FILS   3
#Define AC_BSRA   4
#Define AC_CACHE  5
#Define AC_NIVEL  6

#Ifndef GETF_LOCALHARD
	#Define GETF_LOCALHARD    16
#EndIf
#Ifndef GETF_RETDIRECTORY
	#Define GETF_RETDIRECTORY 128
#EndIf

//-------------------------------------------------------------------
/*/{Protheus.doc} DBTZAUD
Tela de parametros e geracao do pacote.
/*/
//-------------------------------------------------------------------
User Function DBTZAUD()
	Local aPergs   := {}
	Local aRet     := {}
	Local nTamFil  := FWSizeFilial()
	Local cCompet  := Left(DtoS(dDataBase), 6)
	Local cZip     := ""
	Local cDestino := ""
	Local aAc      := Nil

	aAdd(aPergs, {1, "Filial de",                Space(nTamFil),           "",         "", "SM0", "", 50, .F.})
	aAdd(aPergs, {1, "Filial ate",               Replicate("Z", nTamFil),  "",         "", "SM0", "", 50, .T.})
	aAdd(aPergs, {1, "Competencia de (AAAAMM)",  cCompet,                  "@R 9999/99", "", "",  "", 40, .T.})
	aAdd(aPergs, {1, "Competencia ate (AAAAMM)", cCompet,                  "@R 9999/99", "", "",  "", 40, .T.})
	aAdd(aPergs, {6, "Pasta de destino",         PadR("C:\", 200),         "", "", "", 90, .T., "", "C:\", GETF_LOCALHARD + GETF_RETDIRECTORY})
	aAdd(aPergs, {4, "Campos",                   .F., "Exportar todos os campos (inclui dados pessoais que a auditoria nao usa)", 180, "", .F.})

	If !ParamBox(aPergs, "DBTZ - Pacote para Auditoria de Folha", @aRet, , , , , , , "DBTZAUD", .T., .T.)
		Return
	EndIf

	If !fValidar(aRet[3], aRet[4])
		Return
	EndIf

	aAc := fAcessos()
	If aAc == Nil
		Return
	EndIf

	Processa({|| cZip := fGerar(aRet[1], aRet[2], aRet[3], aRet[4], aRet[6], aAc) }, "DBTZ", "Exportando tabelas da folha...", .F.)

	If Empty(cZip)
		Return
	EndIf

	cDestino := AllTrim(aRet[5])
	If Right(cDestino, 1) != "\"
		cDestino += "\"
	EndIf

	If CpyS2T(cZip, cDestino, .T.)
		FErase(cZip)
		MsgInfo("Pacote gerado:" + CRLF + cDestino + fNomeArq(cZip) + CRLF + CRLF + ;
			"Arraste o ZIP na pagina da Auditoria de Folha.", "DBTZ")
	Else
		MsgAlert("O pacote foi gerado no servidor, mas nao foi possivel copiar para " + cDestino + "." + CRLF + ;
			"Arquivo no servidor: " + cZip, "DBTZ")
	EndIf
Return

//-------------------------------------------------------------------
/*/{Protheus.doc} DBTZAUDJ
Geracao sem interface, pelo Schedule do Configurador.
Recebe aParam com empresa e filial nas duas ultimas posicoes; a competencia
e a do mes anterior a data do servidor. O ZIP fica em \dbtz_aud\ no servidor.
Os acessos aplicados sao os do usuario do agendamento. Sem usuario identificado
(ex.: chamada direta por OnStart), a rotina nao exporta.
/*/
//-------------------------------------------------------------------
User Function DBTZAUDJ(xEmp, cFil, cPerDe, cPerAte)
	Local cEmp  := ""
	Local cZip  := ""
	Local aAc   := Nil
	Local lPrep := .F.

	If ValType(xEmp) == "A"
		cEmp   := xEmp[Len(xEmp) - 1]
		cFil   := xEmp[Len(xEmp)]
		cPerDe := ""
	Else
		cEmp := xEmp
	EndIf

	// O Schedule ja prepara o ambiente com o usuario do agendamento
	If Type("cEmpAnt") != "C" .Or. Empty(cEmpAnt)
		RpcSetType(3)
		RpcSetEnv(cEmp, cFil, , , "GPE")
		lPrep := .T.
	EndIf

	If Empty(cPerDe)
		cPerDe := Left(DtoS(FirstDay(Date()) - 1), 6)
	EndIf
	If Empty(cPerAte)
		cPerAte := cPerDe
	EndIf

	If fValidar(cPerDe, cPerAte)
		aAc := fAcessos()
		If aAc != Nil
			cZip := fGerar(Space(FWSizeFilial()), Replicate("Z", FWSizeFilial()), cPerDe, cPerAte, .F., aAc)
		EndIf
		ConOut("[DBTZAUD] " + Iif(Empty(cZip), "nao gerado", "gerado " + cZip))
	EndIf

	If lPrep
		RpcClearEnv()
	EndIf
Return cZip

//-------------------------------------------------------------------
// Acessos do usuario que gera o pacote (definidos no Configurador).
// Retorna {cUser, cNome, aFiliais (vazio = todas), bRestricaoSRA (Nil = sem),
//          oCache, nNivel} ou Nil se nao for possivel garantir os acessos.
//-------------------------------------------------------------------
Static Function fAcessos()
	Local cUser  := Iif(Type("__cUserId") == "C", __cUserId, "")
	Local cFils  := ""
	Local aTok   := {}
	Local aFils  := {}
	Local cExpr  := ""
	Local bSRA   := Nil
	Local nNivel := 1
	Local nTam   := FWSizeFilial()
	Local nI     := 0

	If Empty(cUser)
		fFalha("Usuario nao identificado. A exportacao precisa de um usuario do Protheus para respeitar os acessos do Configurador.")
		Return Nil
	EndIf

	// Sem as funcoes de acesso do SIGAGPE nao da para garantir a restricao: nao exporta
	If !FindFunction("fValidFil") .Or. !FindFunction("ChkRH")
		fFalha("Funcoes de acesso do SIGAGPE (fValidFil/ChkRH) nao encontradas no RPO.")
		Return Nil
	EndIf

	// Filiais permitidas ao usuario. "@@" = todas.
	cFils := AllTrim(fValidFil())
	If !("@@" $ cFils)
		aTok := StrTokArr2(cFils, "/", .F.)
		For nI := 1 To Len(aTok)
			If !Empty(aTok[nI])
				aAdd(aFils, PadR(AllTrim(aTok[nI]), nTam))
			EndIf
		Next nI
		If Empty(aFils)
			fFalha("O usuario nao tem acesso a nenhuma filial.")
			Return Nil
		EndIf
	EndIf

	// Restricao de acesso aos funcionarios (expressao ADVPL sobre a SRA)
	cExpr := AllTrim(ChkRH(FunName(), "SRA", "2"))
	If !Empty(cExpr) .And. Upper(StrTran(cExpr, " ", "")) != ".T."
		bSRA := &("{|| " + cExpr + "}")
	EndIf

	// Nivel do usuario para os campos (X3_NIVEL). Sem a variavel, usa o mais restrito.
	If Type("cNivel") == "N"
		nNivel := cNivel
	EndIf
Return {cUser, AllTrim(UsrRetName(cUser)), aFils, bSRA, JsonObject():New(), nNivel}

//-------------------------------------------------------------------
// O usuario pode ver o funcionario? (restricao da SRA, com cache)
//-------------------------------------------------------------------
Static Function fPermite(cAlias, cFil, cMat, aAc)
	Local cFilSRA := Iif(cAlias == "SRA", cFil, xFilial("SRA", cFil))
	Local cChave  := cFilSRA + cMat
	Local lOk     := .F.
	Local aArea   := {}

	If aAc[AC_BSRA] == Nil
		Return .T.
	EndIf
	If aAc[AC_CACHE][cChave] != Nil
		Return aAc[AC_CACHE][cChave]
	EndIf

	aArea := GetArea()
	DbSelectArea("SRA")
	SRA->(DbSetOrder(1))
	If SRA->(DbSeek(cChave))
		lOk := Eval(aAc[AC_BSRA])
	EndIf
	RestArea(aArea)

	aAc[AC_CACHE][cChave] := lOk
Return lOk

//-------------------------------------------------------------------
// Tira os campos a que o usuario nao tem acesso: nivel (X3_NIVEL)
// e, com a LGPD ativa, dados pessoais/sensiveis sem permissao.
// Retorna {aCamposPermitidos, aCamposSemAcesso}
//-------------------------------------------------------------------
Static Function fCamposPermitidos(aCampos, nNivel)
	Local aOk    := {}
	Local aNeg   := {}
	Local aNomes := {}
	Local aPD    := {}
	Local xNiv   := Nil
	Local cCampo := ""
	Local nI     := 0

	If FindFunction("FwPDCanUse") .And. FwPDCanUse(.T.)
		aEval(aCampos, {|x| aAdd(aNomes, AllTrim(x[1]))})
		aPD := FwProtectedDataUtil():UsrNoAccessFieldsInList(aNomes)
		For nI := 1 To Len(aPD)
			aAdd(aNeg, AllTrim(Iif(ValType(aPD[nI]) == "O", aPD[nI]:cField, aPD[nI])))
		Next nI
	EndIf

	For nI := 1 To Len(aCampos)
		cCampo := AllTrim(aCampos[nI][1])
		xNiv   := GetSX3Cache(cCampo, "X3_NIVEL")
		If aScan(aNeg, cCampo) > 0
			Loop
		ElseIf ValType(xNiv) == "N" .And. xNiv > nNivel
			aAdd(aNeg, cCampo)
		Else
			aAdd(aOk, aCampos[nI])
		EndIf
	Next nI
Return {aOk, aNeg}

//-------------------------------------------------------------------
// Lista SQL das chaves de filial da tabela para as filiais permitidas
//-------------------------------------------------------------------
Static Function fListaFil(cAlias, aFils, cFilDe, cFilAte)
	Local aChaves := {}
	Local cChave  := ""
	Local cRet    := ""
	Local nI      := 0

	For nI := 1 To Len(aFils)
		If aFils[nI] >= cFilDe .And. aFils[nI] <= cFilAte
			cChave := xFilial(cAlias, aFils[nI])
			If aScan(aChaves, cChave) == 0
				aAdd(aChaves, cChave)
			EndIf
		EndIf
	Next nI

	For nI := 1 To Len(aChaves)
		cRet += Iif(nI > 1, ",", "") + "'" + aChaves[nI] + "'"
	Next nI
Return Iif(Empty(cRet), "'#'", cRet)

//-------------------------------------------------------------------
// Confere as competencias
//-------------------------------------------------------------------
Static Function fValidar(cPerDe, cPerAte)
	Local lOk := .T.
	Local cMsg := ""

	If Len(AllTrim(cPerDe)) != 6 .Or. Len(AllTrim(cPerAte)) != 6 .Or. ;
		Val(Right(cPerDe, 2)) < 1 .Or. Val(Right(cPerDe, 2)) > 12 .Or. ;
		Val(Right(cPerAte, 2)) < 1 .Or. Val(Right(cPerAte, 2)) > 12
		cMsg := "Informe as competencias no formato AAAAMM."
	ElseIf cPerAte < cPerDe
		cMsg := "A competencia final e anterior a inicial."
	EndIf

	If !Empty(cMsg)
		lOk := .F.
		If IsBlind()
			ConOut("[DBTZAUD] " + cMsg)
		Else
			MsgStop(cMsg, "DBTZ")
		EndIf
	EndIf
Return lOk

//-------------------------------------------------------------------
// Gera os CSVs e o ZIP no servidor. Retorna o caminho do ZIP ou "".
//-------------------------------------------------------------------
Static Function fGerar(cFilDe, cFilAte, cPerDe, cPerAte, lTodos, aAc)
	Local aTabelas := {"SRA", "SRB", "SRV", "SRC", "SRD", "SRR", "SR8", "SR3", "SRF"}
	Local cIni     := StrZero(Val(Left(cPerDe, 4)) - 1, 4) + "12"
	Local cDtIni   := cIni + "01"
	Local cDtFim   := DtoS(LastDay(StoD(cPerAte + "01")))
	Local cDir     := DBTZ_PASTA + "tmp_" + cEmpAnt + "_" + StrTran(Time(), ":", "") + "\"
	Local cZip     := ""
	Local aArqs    := {}
	Local oManif   := JsonObject():New()
	Local oTabs    := JsonObject():New()
	Local oTab     := Nil
	Local aRes     := {}
	Local nI       := 0
	Local lErro    := .F.

	MakeDir(DBTZ_PASTA)
	MakeDir(cDir)

	fProc(Len(aTabelas) + 1)

	For nI := 1 To Len(aTabelas)
		fProc("Exportando " + aTabelas[nI] + "...")
		aRes := fExportar(aTabelas[nI], cDir, cFilDe, cFilAte, cIni, cPerAte, cDtIni, cDtFim, lTodos, aAc)
		oTab := JsonObject():New()
		oTab["camposSemAcesso"]    := aRes[5]
		oTab["registrosSemAcesso"] := aRes[6]
		If aRes[1]
			oTab["arquivo"]       := aTabelas[nI] + ".csv"
			oTab["linhas"]        := aRes[2]
			oTab["camposAusentes"] := aRes[3]
			aAdd(aArqs, cDir + aTabelas[nI] + ".csv")
		Else
			oTab["erro"] := aRes[4]
			// SRB, SR8, SR3 e SRF sao opcionais; as demais interrompem
			If aScan({"SRA", "SRV", "SRC", "SRD"}, aTabelas[nI]) > 0
				lErro := .T.
			EndIf
		EndIf
		oTabs[aTabelas[nI]] := oTab
	Next nI

	If lErro
		fFalha("Falha ao exportar tabelas obrigatorias. Veja o console do servidor.")
		fLimpar(cDir, aArqs)
		Return ""
	EndIf

	fProc("Compactando...")

	oManif["formato"]       := DBTZ_FORMATO
	oManif["versao"]        := DBTZ_VERSAO
	oManif["gerado"]        := FWTimeStamp(3)
	oManif["empresa"]       := cEmpAnt
	oManif["nomeEmpresa"]   := AllTrim(SM0->M0_NOMECOM)
	oManif["filialDe"]      := AllTrim(cFilDe)
	oManif["filialAte"]     := AllTrim(cFilAte)
	oManif["competenciaDe"] := cPerDe
	oManif["competenciaAte"] := cPerAte
	oManif["janelaDe"]      := cIni
	oManif["todosCampos"]   := lTodos
	oManif["release"]       := GetRPORelease()
	oManif["banco"]         := TcGetDB()
	oManif["usuario"]       := aAc[AC_USER]
	oManif["nomeUsuario"]   := aAc[AC_NOME]
	oManif["filiaisPermitidas"] := Iif(Empty(aAc[AC_FILS]), "todas", fTrimArr(aAc[AC_FILS]))
	oManif["restricaoFuncionarios"] := aAc[AC_BSRA] != Nil
	oManif["nivelUsuario"]  := aAc[AC_NIVEL]
	oManif["tabelas"]       := oTabs

	If !fGravar(cDir + "manifest.json", oManif:ToJson())
		fFalha("Nao foi possivel gravar o manifest.json.")
		fLimpar(cDir, aArqs)
		Return ""
	EndIf
	aAdd(aArqs, cDir + "manifest.json")

	cZip := DBTZ_PASTA + "auditoria_" + cEmpAnt + "_" + cPerDe + Iif(cPerAte != cPerDe, "_" + cPerAte, "") + ;
		"_" + DtoS(Date()) + StrTran(Left(Time(), 5), ":", "") + ".zip"
	FErase(cZip)

	If FZip(cZip, aArqs, cDir) != 0
		fFalha("Falha ao compactar o pacote (FZip).")
		cZip := ""
	EndIf

	fLimpar(cDir, aArqs)
Return cZip

//-------------------------------------------------------------------
// Exporta uma tabela.
// Retorna {lOk, nLinhas, aCamposAusentes, cErro, aCamposSemAcesso, nRegistrosSemAcesso}
//-------------------------------------------------------------------
Static Function fExportar(cAlias, cDir, cFilDe, cFilAte, cIni, cFim, cDtIni, cDtFim, lTodos, aAc)
	Local aStru    := {}
	Local aCampos  := {}
	Local aAusente := {}
	Local aDesej   := fCamposAuditoria(cAlias)
	Local cPref    := Iif(Left(cAlias, 1) == "S", SubStr(cAlias, 2, 2), cAlias) + "_"
	Local cCpoFil  := cPref + "FILIAL"
	Local cQuery   := ""
	Local cWhere   := ""
	Local cTmp     := GetNextAlias()
	Local nHdl     := -1
	Local nLinhas  := 0
	Local cBuf     := ""
	Local cLinha   := ""
	Local nI       := 0
	Local nPos     := 0
	Local xVal     := Nil
	Local bErro    := Nil
	Local cErro    := ""
	Local cCpoMat  := cPref + "MAT"
	Local aPerm    := {}
	Local aNegados := {}
	Local nPosFil  := 0
	Local nPosMat  := 0
	Local nOcultos := 0

	// Tabela existe no dicionario?
	If !ChkFile(cAlias)
		ConOut("[DBTZAUD] " + cAlias + " nao encontrada no dicionario")
		Return {.F., 0, {}, "tabela nao encontrada", {}, 0}
	EndIf
	aStru := (cAlias)->(DbStruct())

	// Campos reais (sem memo). Por padrao, so os que a auditoria usa.
	If lTodos
		For nI := 1 To Len(aStru)
			If aStru[nI][2] != "M"
				aAdd(aCampos, aStru[nI])
			EndIf
		Next nI
	Else
		For nI := 1 To Len(aDesej)
			nPos := aScan(aStru, {|x| AllTrim(x[1]) == aDesej[nI]})
			If nPos > 0 .And. aStru[nPos][2] != "M"
				aAdd(aCampos, aStru[nPos])
			Else
				aAdd(aAusente, aDesej[nI])
			EndIf
		Next nI
	EndIf

	// Campos a que o usuario nao tem acesso ficam de fora
	aPerm    := fCamposPermitidos(aCampos, aAc[AC_NIVEL])
	aCampos  := aPerm[1]
	aNegados := aPerm[2]

	nPosFil := aScan(aCampos, {|x| AllTrim(x[1]) == cCpoFil})
	nPosMat := aScan(aCampos, {|x| AllTrim(x[1]) == cCpoMat})
	If nPosFil == 0
		Return {.F., 0, aAusente, "campo " + cCpoFil + Iif(aScan(aNegados, cCpoFil) > 0, " sem acesso", " ausente"), aNegados, 0}
	EndIf
	If nPosMat == 0 .And. aScan(aStru, {|x| AllTrim(x[1]) == cCpoMat}) > 0
		Return {.F., 0, aAusente, "campo " + cCpoMat + " sem acesso", aNegados, 0}
	EndIf

	// Filtros: filiais permitidas ao usuario (respeitando o compartilhamento da tabela) + janela de periodo
	cWhere := " D_E_L_E_T_ = ' '"
	If Empty(aAc[AC_FILS])
		cWhere += " AND " + cCpoFil + " BETWEEN '" + Iif(Empty(cFilDe), " ", xFilial(cAlias, cFilDe)) + "' AND '" + xFilial(cAlias, cFilAte) + "'"
	Else
		cWhere += " AND " + cCpoFil + " IN (" + fListaFil(cAlias, aAc[AC_FILS], cFilDe, cFilAte) + ")"
	EndIf
	cWhere += fFiltroPeriodo(cAlias, aStru, cIni, cFim, cDtIni, cDtFim)

	cQuery := "SELECT "
	For nI := 1 To Len(aCampos)
		cQuery += Iif(nI > 1, ", ", "") + AllTrim(aCampos[nI][1])
	Next nI
	cQuery += " FROM " + RetSqlName(cAlias)
	cQuery += " WHERE " + cWhere
	cQuery += " ORDER BY " + cCpoFil + Iif(nPosMat > 0, ", " + cCpoMat, "")

	bErro := ErrorBlock({|e| cErro := e:Description, Break(e)})
	Begin Sequence
		DbUseArea(.T., "TOPCONN", TcGenQry(, , ChangeQuery(cQuery)), cTmp, .F., .T.)
		For nI := 1 To Len(aCampos)
			If aCampos[nI][2] == "N"
				TcSetField(cTmp, AllTrim(aCampos[nI][1]), "N", aCampos[nI][3], aCampos[nI][4])
			EndIf
		Next nI
	End Sequence
	ErrorBlock(bErro)

	If !Empty(cErro) .Or. Select(cTmp) == 0
		ConOut("[DBTZAUD] " + cAlias + ": " + cErro + " | " + cQuery)
		Return {.F., 0, aAusente, "erro na consulta: " + cErro, aNegados, 0}
	EndIf

	nHdl := FCreate(cDir + cAlias + ".csv")
	If nHdl < 0
		(cTmp)->(DbCloseArea())
		Return {.F., 0, aAusente, "nao foi possivel criar o arquivo (FError " + cValToChar(FError()) + ")", aNegados, 0}
	EndIf

	// Cabecalho
	cLinha := ""
	For nI := 1 To Len(aCampos)
		cLinha += Iif(nI > 1, ";", "") + AllTrim(aCampos[nI][1])
	Next nI
	FWrite(nHdl, cLinha + CRLF)

	While !(cTmp)->(Eof())
		// Funcionario fora da restricao de acesso do usuario: nao exporta
		If nPosMat > 0 .And. !fPermite(cAlias, (cTmp)->(FieldGet(nPosFil)), (cTmp)->(FieldGet(nPosMat)), aAc)
			nOcultos++
			(cTmp)->(DbSkip())
			Loop
		EndIf
		cLinha := ""
		For nI := 1 To Len(aCampos)
			xVal := (cTmp)->(FieldGet(nI))
			cLinha += Iif(nI > 1, ";", "") + fFormatar(xVal, aCampos[nI][4])
		Next nI
		cBuf += cLinha + CRLF
		nLinhas++
		If nLinhas % DBTZ_BUFFER == 0
			FWrite(nHdl, cBuf)
			cBuf := ""
		EndIf
		(cTmp)->(DbSkip())
	EndDo

	If !Empty(cBuf)
		FWrite(nHdl, cBuf)
	EndIf
	FClose(nHdl)
	(cTmp)->(DbCloseArea())

	ConOut("[DBTZAUD] " + cAlias + ": " + cValToChar(nLinhas) + " linhas" + ;
		Iif(nOcultos > 0, ", " + cValToChar(nOcultos) + " sem acesso", "") + ;
		Iif(Len(aNegados) > 0, ", campos sem acesso: " + ArrTokStr(aNegados, ","), ""))
Return {.T., nLinhas, aAusente, "", aNegados, nOcultos}

//-------------------------------------------------------------------
// Filtro de periodo de cada tabela. So usa campos que existem na base.
//-------------------------------------------------------------------
Static Function fFiltroPeriodo(cAlias, aStru, cIni, cFim, cDtIni, cDtFim)
	Local cRet := ""
	Local bTem := {|c| aScan(aStru, {|x| AllTrim(x[1]) == c}) > 0}
	Local aOu  := {}
	Local nI   := 0

	Do Case
	Case cAlias == "SRA"
		// Ativos e desligados a partir do inicio da janela
		cRet := " AND (RA_DEMISSA = ' ' OR RA_DEMISSA >= '" + cDtIni + "')"

	Case cAlias == "SRD"
		If Eval(bTem, "RD_PERIODO")
			aAdd(aOu, "RD_PERIODO BETWEEN '" + cIni + "' AND '" + cFim + "'")
		EndIf
		If Eval(bTem, "RD_DATARQ")
			aAdd(aOu, "RD_DATARQ BETWEEN '" + cIni + "' AND '" + cFim + "'")
		EndIf

	Case cAlias == "SRR"
		If Eval(bTem, "RR_PERIODO")
			aAdd(aOu, "RR_PERIODO BETWEEN '" + cIni + "' AND '" + cFim + "'")
		EndIf
		If Eval(bTem, "RR_DATA")
			aAdd(aOu, "RR_DATA BETWEEN '" + cDtIni + "' AND '" + cDtFim + "'")
		EndIf

	Case cAlias == "SR8"
		cRet := " AND R8_DATAINI <= '" + cDtFim + "'"
		If Eval(bTem, "R8_DATAFIM")
			cRet += " AND (R8_DATAFIM = ' ' OR R8_DATAFIM >= '" + cDtIni + "')"
		EndIf

	Case cAlias == "SR3"
		cRet := " AND R3_DATA <= '" + cDtFim + "'"
	EndCase

	If Len(aOu) > 0
		cRet += " AND ("
		For nI := 1 To Len(aOu)
			cRet += Iif(nI > 1, " OR ", "") + aOu[nI]
		Next nI
		cRet += ")"
	EndIf
Return cRet

//-------------------------------------------------------------------
// Campos lidos pela auditoria (mesma lista do js/csv.js e do calc.js).
// Os que nao existirem na base sao ignorados e listados no manifest.
//-------------------------------------------------------------------
Static Function fCamposAuditoria(cAlias)
	Local aRet := {}

	Do Case
	Case cAlias == "SRA"
		aRet := {"RA_FILIAL", "RA_MAT", "RA_NOME", "RA_CIC", "RA_PIS", "RA_NASC", "RA_ADMISSA", "RA_DEMISSA", ;
			"RA_SITFOLH", "RA_CATEFD", "RA_CATFUNC", "RA_CC", "RA_SALARIO", "RA_HRSMES", "RA_DEPIR", "RA_DEPSF"}
	Case cAlias == "SRB"
		aRet := {"RB_FILIAL", "RB_MAT", "RB_NOME", "RB_DTNASC", "RB_GRAUPAR", "RB_TIPIR", "RB_TIPSF", "RB_DTBAIXA"}
	Case cAlias == "SRC"
		aRet := {"RC_FILIAL", "RC_MAT", "RC_PD", "RC_VALOR", "RC_HORAS", "RC_PERIODO", "RC_ROTEIR", "RC_DATA", "RC_TIPO2", "RC_CC"}
	Case cAlias == "SRD"
		aRet := {"RD_FILIAL", "RD_MAT", "RD_PD", "RD_VALOR", "RD_HORAS", "RD_PERIODO", "RD_DATARQ", "RD_ROTEIR", "RD_DATPGT", "RD_TIPO2", "RD_CC"}
	Case cAlias == "SRR"
		aRet := {"RR_FILIAL", "RR_MAT", "RR_PD", "RR_VALOR", "RR_HORAS", "RR_PERIODO", "RR_ROTEIR", "RR_DATA", "RR_TIPO3", "RR_CC"}
	Case cAlias == "SRV"
		aRet := {"RV_FILIAL", "RV_COD", "RV_DESC", "RV_TIPOCOD", "RV_TIPO", "RV_PERC", "RV_CODFOL", ;
			"RV_INSS", "RV_IR", "RV_FGTS", "RV_REFFER", "RV_REF13", "RV_MED13", "RV_HE", "RV_DSRHE", ;
			"RV_EMPCONS", "RV_INCORP", "RV_BASECAL", "RV_INCCP", "RV_INCIRF", "RV_INCFGT", "RV_NATCONT", "RV_NATUREZ"}
	Case cAlias == "SR8"
		aRet := {"R8_FILIAL", "R8_MAT", "R8_DATAINI", "R8_DATAFIM", "R8_DURACAO", "R8_TIPOAFA", "R8_TIPO", "R8_DESC"}
	Case cAlias == "SR3"
		aRet := {"R3_FILIAL", "R3_MAT", "R3_DATA", "R3_SEQ", "R3_TIPO", "R3_PD", "R3_VALOR"}
	Case cAlias == "SRF"
		aRet := {"RF_FILIAL", "RF_MAT", "RF_DATABAS", "RF_DATAFIM", "RF_DFERVEN", "RF_DFERPRO", "RF_DFERANT", "RF_STATUS", "RF_DATAINI"}
	EndCase
Return aRet

//-------------------------------------------------------------------
// Valor -> texto do CSV
//-------------------------------------------------------------------
Static Function fFormatar(xVal, nDec)
	Local cRet := ""
	Local cTipo := ValType(xVal)

	Do Case
	Case cTipo == "N"
		cRet := AllTrim(Str(xVal, 20, nDec))
	Case cTipo == "D"
		cRet := DtoS(xVal)
	Case cTipo == "L"
		cRet := Iif(xVal, "T", "F")
	Case cTipo == "C"
		cRet := RTrim(xVal)
		If ";" $ cRet .Or. '"' $ cRet .Or. Chr(10) $ cRet .Or. Chr(13) $ cRet
			cRet := '"' + StrTran(cRet, '"', '""') + '"'
		EndIf
	EndCase
Return cRet

//-------------------------------------------------------------------
Static Function fGravar(cArq, cTexto)
	Local nHdl := FCreate(cArq)
	If nHdl < 0
		Return .F.
	EndIf
	FWrite(nHdl, cTexto)
	FClose(nHdl)
Return .T.

//-------------------------------------------------------------------
Static Function fLimpar(cDir, aArqs)
	Local nI := 0
	For nI := 1 To Len(aArqs)
		FErase(aArqs[nI])
	Next nI
	DirRemove(cDir)
Return

//-------------------------------------------------------------------
Static Function fFalha(cMsg)
	ConOut("[DBTZAUD] " + cMsg)
	If !IsBlind()
		MsgStop(cMsg, "DBTZ")
	EndIf
Return

//-------------------------------------------------------------------
// Barra de progresso (so com interface): numero = total, texto = passo
//-------------------------------------------------------------------
Static Function fProc(xPasso)
	If IsBlind()
		Return
	EndIf
	If ValType(xPasso) == "N"
		ProcRegua(xPasso)
	Else
		IncProc(xPasso)
	EndIf
Return

//-------------------------------------------------------------------
Static Function fTrimArr(aArr)
	Local aRet := {}
	aEval(aArr, {|x| aAdd(aRet, AllTrim(x))})
Return aRet

//-------------------------------------------------------------------
Static Function fNomeArq(cCaminho)
Return SubStr(cCaminho, RAt("\", cCaminho) + 1)
