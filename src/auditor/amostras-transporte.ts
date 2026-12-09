/**
 * AMOSTRAS DE CT-e E NFS-e
 *
 * Mesma função das amostras de NF-e: reproduzir defeito real para demonstrar a
 * auditoria. Aqui o leiaute muda — CT-e tem o grupo uma vez no documento; a
 * NFS-e (DPS) tem CST/cClassTrib em trib, conforme NT 009.
 */

const CTE_CORRETO = `<?xml version="1.0" encoding="UTF-8"?>
<cteProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/cte">
 <CTe>
  <infCte Id="CTe35260544555666000177570010000000011000000016" versao="4.00">
   <ide>
    <cUF>35</cUF><cCT>00000001</cCT><CFOP>6353</CFOP><natOp>Prestação de serviço de transporte</natOp>
    <mod>57</mod><serie>1</serie><nCT>1</nCT>
    <dhEmi>2026-05-10T09:00:00-03:00</dhEmi><tpImp>1</tpImp><tpEmis>1</tpEmis><tpCTe>0</tpCTe>
    <tpAmb>2</tpAmb><procEmi>0</procEmi><verProc>ERP-AMOSTRA-1.0</verProc>
   </ide>
   <emit>
    <CNPJ>44555666000177</CNPJ><xNome>Transportadora Exemplo Ltda</xNome>
    <enderEmit><xLgr>Rodovia Exemplo</xLgr><nro>10</nro><xBairro>Distrito</xBairro><cMun>3550308</cMun><xMun>Sao Paulo</xMun><UF>SP</UF><CEP>01001000</CEP></enderEmit>
    <CRT>3</CRT>
   </emit>
   <dest>
    <CNPJ>22333444000185</CNPJ><xNome>Cliente Exemplo SA</xNome>
    <enderDest><xLgr>Av Exemplo</xLgr><nro>200</nro><xBairro>Centro</xBairro><cMun>3304557</cMun><xMun>Rio de Janeiro</xMun><UF>RJ</UF><CEP>20000000</CEP></enderDest>
   </dest>
   <vPrest>
    <vTPrest>1000.00</vTPrest><vRec>1000.00</vRec>
    <Comp><xNome>Frete peso</xNome><vComp>1000.00</vComp></Comp>
   </vPrest>
   <imp>
    <ICMS><ICMS00><CST>00</CST><vBC>1000.00</vBC><pICMS>12.0000</pICMS><vICMS>120.00</vICMS></ICMS00></ICMS>
    <IBSCBS>
     <CST>000</CST>
     <cClassTrib>000001</cClassTrib>
     <gIBSCBS>
      <vBC>880.00</vBC>
      <gIBSUF><pIBSUF>0.1000</pIBSUF><vIBSUF>0.88</vIBSUF></gIBSUF>
      <gIBSMun><pIBSMun>0.0000</pIBSMun><vIBSMun>0.00</vIBSMun></gIBSMun>
      <vIBS>0.88</vIBS>
      <gCBS><pCBS>0.9000</pCBS><vCBS>7.92</vCBS></gCBS>
     </gIBSCBS>
    </IBSCBS>
   </imp>
   <totals>
    <vBC>880.00</vBC><vICMS>120.00</vICMS>
    <gIBSUFTot><vIBSUF>0.88</vIBSUF></gIBSUFTot>
    <gIBSMunTot><vIBSMun>0.00</vIBSMun></gIBSMunTot>
    <vIBSTot>0.88</vIBSTot>
    <gCBSTot><vCBS>7.92</vCBS></gCBSTot>
   </totals>
  </infCte>
 </CTe>
</cteProc>`;

const CTE_BASE_ERrada = `<?xml version="1.0" encoding="UTF-8"?>
<cteProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/cte">
 <CTe>
  <infCte Id="CTe35260544555666000177570010000000021000000013" versao="4.00">
   <ide><cUF>35</cUF><cCT>00000001</cCT><mod>57</mod><serie>1</serie><nCT>2</nCT><dhEmi>2026-05-10T09:00:00-03:00</dhEmi><tpEmis>1</tpEmis><tpAmb>2</tpAmb></ide>
   <emit><CNPJ>44555666000177</CNPJ><xNome>Transportadora Exemplo Ltda</xNome><CRT>3</CRT></emit>
   <dest><CNPJ>22333444000185</CNPJ><xNome>Cliente Exemplo SA</xNome></dest>
   <vPrest><vTPrest>1000.00</vTPrest><vRec>1000.00</vRec></vPrest>
   <imp>
    <ICMS><ICMS00><CST>00</CST><vBC>1000.00</vBC><pICMS>12.0000</pICMS><vICMS>120.00</vICMS></ICMS00></ICMS>
    <IBSCBS>
     <CST>000</CST>
     <cClassTrib>000001</cClassTrib>
     <gIBSCBS>
      <vBC>1000.00</vBC>
      <gIBSUF><pIBSUF>0.1000</pIBSUF><vIBSUF>1.00</vIBSUF></gIBSUF>
      <gIBSMun><pIBSMun>0.0000</pIBSMun><vIBSMun>0.00</vIBSMun></gIBSMun>
      <vIBS>1.00</vIBS>
      <gCBS><pCBS>0.9000</pCBS><vCBS>9.00</vCBS></gCBS>
     </gIBSCBS>
    </IBSCBS>
   </imp>
  </infCte>
 </CTe>
</cteProc>`;

const DPS_CORRETA = `<?xml version="1.0" encoding="UTF-8"?>
<DPS versao="1.01" xmlns="http://www.sped.fazenda.gov.br/nfse">
 <infDPS Id="DPS3550308211222333000181000000000000010" versao="1.01">
  <tpAmb>2</tpAmb><dhEmi>2026-04-20T10:00:00-03:00</dhEmi><dCompet>2026-04-20</dCompet>
  <cIndOp>100301</cIndOp>
  <prest><CNPJ>33444555000166</CNPJ><xNome>Prestadora Exemplo Ltda</xNome>
   <regTrib><opSimpNac>2</opSimpNac><regApIBSCBSSN>1</regApIBSCBSSN></regTrib>
  </prest>
  <toma><CNPJ>22333444000185</CNPJ><xNome>Tomador Exemplo SA</xNome></toma>
  <serv><cServ><cTribNac>010701</cTribNac><cNBS>115021000</cNBS><xDescServ>Consultoria em TI</xDescServ></cServ></serv>
  <valores>
   <vServPrest><vServ>1000.00</vServ></vServPrest>
   <tribMun><tribISSQN>1</tribISSQN><vISSQN>50.00</vISSQN></tribMun>
   <tribFed><vPis>6.50</vPis><vCofins>30.00</vCofins></tribFed>
  </valores>
  <IBSCBS ind_gIBSCBS="1">
   <valores>
    <trib>
     <CST>000</CST>
     <cClassTrib>000001</cClassTrib>
     <gIBSCBS>
      <vBC>913.50</vBC>
      <gIBSUF><pIBSUF>0.1000</pIBSUF><vIBSUF>0.91</vIBSUF></gIBSUF>
      <gIBSMun><pIBSMun>0.0000</pIBSMun><vIBSMun>0.00</vIBSMun></gIBSMun>
      <vIBS>0.91</vIBS>
      <gCBS><pCBS>0.9000</pCBS><vCBS>8.22</vCBS></gCBS>
     </gIBSCBS>
    </trib>
   </valores>
  </IBSCBS>
 </infDPS>
</DPS>`;

const DPS_BASE_2027_ERRADA = `<?xml version="1.0" encoding="UTF-8"?>
<DPS versao="1.01" xmlns="http://www.sped.fazenda.gov.br/nfse">
 <infDPS Id="DPS3550308211222333000181000000000000011" versao="1.01">
  <tpAmb>2</tpAmb><dhEmi>2027-03-15T10:00:00-03:00</dhEmi><dCompet>2027-03-15</dCompet>
  <cIndOp>100301</cIndOp>
  <prest><CNPJ>33444555000166</CNPJ><xNome>Prestadora Exemplo Ltda</xNome>
   <regTrib><opSimpNac>2</opSimpNac><regApIBSCBSSN>1</regApIBSCBSSN></regTrib>
  </prest>
  <toma><CNPJ>22333444000185</CNPJ><xNome>Tomador Exemplo SA</xNome></toma>
  <serv><cServ><cTribNac>010701</cTribNac><cNBS>115021000</cNBS><xDescServ>Consultoria em TI</xDescServ></cServ></serv>
  <valores>
   <vServPrest><vServ>1000.00</vServ></vServPrest>
   <tribMun><tribISSQN>1</tribISSQN><vISSQN>50.00</vISSQN></tribMun>
   <tribFed><vPis>6.50</vPis><vCofins>30.00</vCofins></tribFed>
  </valores>
  <IBSCBS ind_gIBSCBS="1">
   <valores>
    <trib>
     <CST>000</CST>
     <cClassTrib>000001</cClassTrib>
     <gIBSCBS>
      <vBC>913.50</vBC>
      <gIBSUF><pIBSUF>0.0500</pIBSUF><vIBSUF>0.46</vIBSUF></gIBSUF>
      <gIBSMun><pIBSMun>0.0500</pIBSMun><vIBSMun>0.46</vIBSMun></gIBSMun>
      <vIBS>0.92</vIBS>
      <gCBS><pCBS>0.9000</pCBS><vCBS>8.22</vCBS></gCBS>
     </gIBSCBS>
    </trib>
   </valores>
  </IBSCBS>
 </infDPS>
</DPS>`;

/**
 * DPS com os três defeitos clássicos de quem adaptou o emissor de NF-e:
 *   - `ind_gIBSCBS = 0` num CST que exige detalhamento (E0901)
 *   - `cClassTrib` com prefixo diferente do CST (rej. 1024)
 *   - NBS ausente e `cIndOp` fora do formato de 6 dígitos
 */
const DPS_DEFEITOS_NT009 = `<?xml version="1.0" encoding="UTF-8"?>
<DPS versao="1.01" xmlns="http://www.sped.fazenda.gov.br/nfse">
 <infDPS Id="DPS3550308211222333000181000000000000012" versao="1.01">
  <tpAmb>2</tpAmb><dhEmi>2026-06-10T09:00:00-03:00</dhEmi><dCompet>2026-06-10</dCompet>
  <cIndOp>10030</cIndOp>
  <prest><CNPJ>33444555000166</CNPJ><xNome>Prestadora Exemplo Ltda</xNome>
   <regTrib><opSimpNac>2</opSimpNac><regApIBSCBSSN>9</regApIBSCBSSN></regTrib>
  </prest>
  <toma><CNPJ>22333444000185</CNPJ><xNome>Tomador Exemplo SA</xNome></toma>
  <serv><cServ><cTribNac>010701</cTribNac><xDescServ>Consultoria em TI</xDescServ></cServ></serv>
  <valores>
   <vServPrest><vServ>1000.00</vServ></vServPrest>
   <tribMun><tribISSQN>1</tribISSQN><vISSQN>50.00</vISSQN></tribMun>
  </valores>
  <IBSCBS ind_gIBSCBS="0">
   <valores>
    <trib>
     <CST>000</CST>
     <cClassTrib>200001</cClassTrib>
    </trib>
   </valores>
  </IBSCBS>
 </infDPS>
</DPS>`;

export const AMOSTRAS_TRANSPORTE = {
  cteCorreto: { nome: "CT-e correto", xml: CTE_CORRETO },
  cteBaseErrada: { nome: "CT-e com ICMS na base", xml: CTE_BASE_ERrada },
  dpsCorreta: { nome: "NFS-e (DPS) correta 2026", xml: DPS_CORRETA },
  dpsBase2027: { nome: "NFS-e 2027 com fórmula de 2026", xml: DPS_BASE_2027_ERRADA },
  dpsDefeitosNt009: { nome: "NFS-e com defeitos da NT 009", xml: DPS_DEFEITOS_NT009 },
};
