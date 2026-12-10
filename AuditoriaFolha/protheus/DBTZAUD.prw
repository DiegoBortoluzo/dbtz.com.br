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
 * Uso:
 *   - Menu: U_DBTZAUD   (tela de parametros; o ZIP e copiado para a pasta escolhida)
 *   - Job/Schedule: U_DBTZAUDJ  (ver a funcao; o ZIP fica em \dbtz_aud\ no servidor)
 *
 * Janela de dados: da competencia de dezembro do ano anterior a "competencia de"
 * ate a "competencia ate". Cobre a comparacao com o mes anterior (inclusive janeiro),
 * a 1a parcela do 13o paga no ano, as ferias do mes anterior e as rescisoes do ano.
 */

#Define DBTZ_VERSAO   "1.0.0"
#Define DBTZ_FORMATO  "dbtz-auditoria-folha"
#Define DBTZ_PASTA    "\dbtz_aud\"
#Define DBTZ_BUFFER   500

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

	Processa({|| cZip := fGerar(aRet[1], aRet[2], aRet[3], aRet[4], aRet[6]) }, "DBTZ", "Exportando tabelas da folha...", .F.)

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
Geracao sem interface (job ou Schedule).
Chamada direta: U_DBTZAUDJ("01", "01", "202611", "202611")
Schedule: recebe aParam com empresa e filial nas duas ultimas posicoes;
a competencia e a do mes anterior a data do servidor.
O ZIP fica em \dbtz_aud\ no servidor.
/*/
//-------------------------------------------------------------------
User Function DBTZAUDJ(xEmp, cFil, cPerDe, cPerAte)
	Local cEmp := ""
	Local cZip := ""

	If ValType(xEmp) == "A"
		cEmp   := xEmp[Len(xEmp) - 1]
		cFil   := xEmp[Len(xEmp)]
		cPerDe := ""
	Else
		cEmp := xEmp
	EndIf

	RpcSetType(3)
	RpcSetEnv(cEmp, cFil, , , "GPE")

	If Empty(cPerDe)
		cPerDe := Left(DtoS(FirstDay(Date()) - 1), 6)
	EndIf
	If Empty(cPerAte)
		cPerAte := cPerDe
	EndIf

	If fValidar(cPerDe, cPerAte)
		cZip := fGerar(Space(FWSizeFilial()), Replicate("Z", FWSizeFilial()), cPerDe, cPerAte, .F.)
		ConOut("[DBTZAUD] " + Iif(Empty(cZip), "falhou", "gerado " + cZip))
	EndIf

	RpcClearEnv()
Return cZip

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
Static Function fGerar(cFilDe, cFilAte, cPerDe, cPerAte, lTodos)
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
		aRes := fExportar(aTabelas[nI], cDir, cFilDe, cFilAte, cIni, cPerAte, cDtIni, cDtFim, lTodos)
		oTab := JsonObject():New()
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
// Exporta uma tabela. Retorna {lOk, nLinhas, aCamposAusentes, cErro}
//-------------------------------------------------------------------
Static Function fExportar(cAlias, cDir, cFilDe, cFilAte, cIni, cFim, cDtIni, cDtFim, lTodos)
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

	// Tabela existe no dicionario?
	If !ChkFile(cAlias)
		ConOut("[DBTZAUD] " + cAlias + " nao encontrada no dicionario")
		Return {.F., 0, {}, "tabela nao encontrada"}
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

	If aScan(aCampos, {|x| AllTrim(x[1]) == cCpoFil}) == 0
		Return {.F., 0, aAusente, "campo " + cCpoFil + " ausente"}
	EndIf

	// Filtros: filial (respeitando o compartilhamento da tabela) + janela de periodo
	cWhere := " D_E_L_E_T_ = ' '"
	cWhere += " AND " + cCpoFil + " BETWEEN '" + Iif(Empty(cFilDe), " ", xFilial(cAlias, cFilDe)) + "' AND '" + xFilial(cAlias, cFilAte) + "'"
	cWhere += fFiltroPeriodo(cAlias, aStru, cIni, cFim, cDtIni, cDtFim)

	cQuery := "SELECT "
	For nI := 1 To Len(aCampos)
		cQuery += Iif(nI > 1, ", ", "") + AllTrim(aCampos[nI][1])
	Next nI
	cQuery += " FROM " + RetSqlName(cAlias)
	cQuery += " WHERE " + cWhere
	cQuery += " ORDER BY " + cCpoFil + Iif(aScan(aCampos, {|x| AllTrim(x[1]) == cPref + "MAT"}) > 0, ", " + cPref + "MAT", "")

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
		Return {.F., 0, aAusente, "erro na consulta: " + cErro}
	EndIf

	nHdl := FCreate(cDir + cAlias + ".csv")
	If nHdl < 0
		(cTmp)->(DbCloseArea())
		Return {.F., 0, aAusente, "nao foi possivel criar o arquivo (FError " + cValToChar(FError()) + ")"}
	EndIf

	// Cabecalho
	cLinha := ""
	For nI := 1 To Len(aCampos)
		cLinha += Iif(nI > 1, ";", "") + AllTrim(aCampos[nI][1])
	Next nI
	FWrite(nHdl, cLinha + CRLF)

	While !(cTmp)->(Eof())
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

	ConOut("[DBTZAUD] " + cAlias + ": " + cValToChar(nLinhas) + " linhas")
Return {.T., nLinhas, aAusente, ""}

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
Static Function fNomeArq(cCaminho)
Return SubStr(cCaminho, RAt("\", cCaminho) + 1)
