"""Offline unit tests for deterministic JATS XML parser (LIT-2)."""

import pytest

from app.modules.literature.jats_parser import PARSER_VERSION, JatsParseError, parse_jats_xml

SAMPLE_JATS_XML = b"""<?xml version="1.0" encoding="UTF-8"?>
<article xmlns:xlink="http://www.w3.org/1999/xlink">
  <front>
    <article-meta>
      <permissions>
        <copyright-statement>Copyright 2025 The Authors</copyright-statement>
        <license xlink:href="https://creativecommons.org/licenses/by/4.0/">
          <license-p>This is an open-access article distributed under CC BY 4.0.</license-p>
        </license>
      </permissions>
      <abstract>
        <p>Abstract summary of construct expression.</p>
      </abstract>
    </article-meta>
  </front>
  <body>
    <sec sec-type="methods">
      <title>Materials and Methods</title>
      <!-- Empty parent section containing only child subsections -->
      <sec>
        <title>Protein Expression</title>
        <p>Construct was expressed in E. coli BL21(DE3) as described
          <xref ref-type="bibr" rid="B1">[1]</xref>.</p>
        <p>Purification used Ni-NTA affinity chromatography
          <xref ref-type="bibr" rid="B1">[1]</xref>
          <xref ref-type="bibr" rid="B2">[2]</xref>.</p>
        <table-wrap id="T1">
          <label>Table 1</label>
          <caption><p>Expression yields across hosts.</p></caption>
        </table-wrap>
      </sec>
    </sec>
    <sec sec-type="results">
      <title>Results</title>
      <p>Soluble yield reached 12 mg/L.</p>
      <fig id="F1">
        <label>Figure 1</label>
        <caption><p>SDS-PAGE gel of purified construct.</p></caption>
      </fig>
    </sec>
  </body>
  <back>
    <ref-list>
      <ref id="B1">
        <mixed-citation>
          <article-title>Foundational expression protocol</article-title>
          <year>2020</year>
          <pub-id pub-id-type="doi">10.1000/ref.1</pub-id>
          <pub-id pub-id-type="pmid">11111111</pub-id>
        </mixed-citation>
      </ref>
      <ref id="B2">
        <mixed-citation>
          <article-title>Ni-NTA purification notes</article-title>
          <year>2021</year>
        </mixed-citation>
      </ref>
    </ref-list>
  </back>
</article>
"""


def test_jats_parser_preserves_hierarchy_empty_sections_offsets_and_license() -> None:
    doc = parse_jats_xml(SAMPLE_JATS_XML)
    assert doc.parser_version == PARSER_VERSION
    assert doc.license_url == "https://creativecommons.org/licenses/by/4.0/"
    assert "CC BY 4.0" in (doc.license_text or "")
    assert doc.copyright_statement == "Copyright 2025 The Authors"

    # Sections: abstract (0), Methods empty parent (1), Protein Expression child (2), Results (3)
    assert len(doc.sections) == 4
    assert doc.sections[0].section_path == "abstract"
    assert doc.sections[1].section_path == "1"
    assert doc.sections[1].section_type == "methods"
    assert doc.sections[1].parent_section_index is None
    assert doc.sections[2].section_path == "1.1"
    assert doc.sections[2].parent_section_index == 1  # child of empty Methods parent
    assert doc.sections[2].section_type == "methods"  # inherited from methods parent
    assert doc.sections[3].section_path == "2"
    assert doc.sections[3].section_type == "results"

    # Paragraphs: 1 in abstract, 0 in empty parent (1), 2 in child (2), 1 in results (3)
    assert len(doc.paragraphs) == 4
    assert [p.section_index for p in doc.paragraphs] == [0, 2, 2, 3]
    assert [p.paragraph_key for p in doc.paragraphs] == [
        "sabstract:p0",
        "s1.1:p0",
        "s1.1:p1",
        "s2:p0",
    ]
    assert doc.paragraphs[1].xref_rids == ["B1"]
    assert doc.paragraphs[2].xref_rids == ["B1", "B2"]

    # Offsets match canonical newline-joined document text verbatim
    canonical_doc = "\n".join(p.text for p in doc.paragraphs)
    for para in doc.paragraphs:
        assert canonical_doc[para.char_start : para.char_end] == para.text

    # Tables, figures, and bibliographic references
    assert len(doc.tables) == 1
    assert doc.tables[0]["label"] == "Table 1"
    assert len(doc.figures) == 1
    assert doc.figures[0]["label"] == "Figure 1"
    assert len(doc.references) == 2
    assert doc.references[0]["rid"] == "B1"
    assert doc.references[0]["doi"] == "10.1000/ref.1"


def test_jats_parser_rejects_malformed_and_xxe_doctype() -> None:
    with pytest.raises(JatsParseError, match="Malformed"):
        parse_jats_xml(b"<article><body><p>unclosed")

    xxe_payload = (
        b'<?xml version="1.0"?>'
        b'<!DOCTYPE article [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>'
        b"<article><body><p>&xxe;</p></body></article>"
    )
    with pytest.raises(JatsParseError, match="disallowed"):
        parse_jats_xml(xxe_payload)

    with pytest.raises(JatsParseError, match="Expected <article>"):
        parse_jats_xml(b"<html><body>not jats</body></html>")


def test_jats_parser_explicit_child_sec_type_not_overwritten_and_other_stays_other() -> None:
    xml = b"""<?xml version="1.0" encoding="UTF-8"?>
<article>
  <body>
    <sec sec-type="methods">
      <title>Methods</title>
      <sec>
        <title>Cloning and Expression</title>
        <p>Inherits methods from parent.</p>
      </sec>
      <sec sec-type="results">
        <title>Preliminary Yield Summary</title>
        <p>Explicitly marked results; must not be overwritten.</p>
      </sec>
    </sec>
    <sec>
      <title>Appendix</title>
      <sec>
        <title>Supplementary Notes</title>
        <p>Neither parent nor child has a meaningful type.</p>
      </sec>
    </sec>
  </body>
</article>
"""
    doc = parse_jats_xml(xml)
    by_path = {s.section_path: s for s in doc.sections}
    assert by_path["1"].section_type == "methods"
    assert by_path["1.1"].section_type == "methods"
    assert by_path["1.2"].section_type == "results"
    assert by_path["2"].section_type == "other"
    assert by_path["2.1"].section_type == "other"
