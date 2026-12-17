import json,sys,tempfile,unittest
from pathlib import Path
import fitz
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'cli'))
from convert import convert
ROOT=Path(__file__).resolve().parents[1]
class ParserTests(unittest.TestCase):
 def test_synthetic(self):
  src=ROOT/'fixtures'/'synthetic-mixed.pdf'
  with tempfile.TemporaryDirectory() as tmp:
   d=convert(src,Path(tmp)/'out.json')
   self.assertEqual(len(d['pages']),5)
   p=d['pages'][0]; text=' '.join(e.get('text','') for e in p['elements']);self.assertIn('Hello',text);self.assertIn('한글',text);self.assertIn('int main',text)
   self.assertTrue(any(e['kind']=='vector' for e in p['elements']));self.assertTrue(any(e['kind']=='image' for e in d['pages'][1]['elements']))
   self.assertEqual(d['pages'][2]['elements'],[]);self.assertEqual(d['pages'][2]['unsupported'],[])
   self.assertEqual((d['pages'][3]['w'],d['pages'][3]['h']),(200,300))
   self.assertEqual((d['pages'][4]['w'],d['pages'][4]['h']),(240,140))
   self.assertTrue(all(p['reference']['data'].startswith('iVBOR') for p in d['pages']))
 def test_password_and_corruption(self):
  with tempfile.TemporaryDirectory() as tmp:
   tmp=Path(tmp);d=fitz.open();d.new_page();d.save(tmp/'locked.pdf',encryption=fitz.PDF_ENCRYPT_AES_256,user_pw='test-password',owner_pw='owner-password');d.close()
   with self.assertRaises(ValueError):convert(tmp/'locked.pdf',tmp/'x.json')
   self.assertEqual(len(convert(tmp/'locked.pdf',tmp/'x.json',password='test-password')['pages']),1)
   (tmp/'bad.pdf').write_bytes(b'not a PDF')
   with self.assertRaises(Exception):convert(tmp/'bad.pdf',tmp/'x.json')
 def test_recovery_fixture(self):
  d=json.loads((ROOT/'fixtures'/'legacy-synthetic.json').read_text(encoding='utf-8'));self.assertEqual(len(d['pages']),19)
  for p in d['pages']:
   self.assertTrue(any(e['kind']=='text' for e in p['elements']));self.assertEqual(len({e['id'] for e in p['elements']}),len(p['elements']));self.assertFalse(any('Page parse failed' in x for x in p['unsupported']))
  self.assertIn('Recovery seed 09', ' '.join(e.get('text','') for e in d['pages'][8]['elements']))
if __name__=='__main__':unittest.main()
