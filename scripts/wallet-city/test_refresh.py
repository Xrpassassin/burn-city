import unittest
import refresh as r

A='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh'
B='rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv'
H='A'*64
def fixture(delivered,**tx):
    return {'validated':True,'hash':H,'tx_json':dict(TransactionType='Payment',Account=A,Destination=B,date=999,**tx),
            'meta':dict(TransactionResult='tesSUCCESS',delivered_amount=delivered,AffectedNodes=[])}
class MovementTests(unittest.TestCase):
    def test_receipt_uses_delivered_and_not_requested(self):
        x=fixture('500000',Amount='900000')
        self.assertEqual(r.payment(x,r.TOKENS['BURN'])[:5],(A,B,'XRP transfer','XRP',r.D('0.5')))
    def test_rejects_cross_currency_and_unvalidated(self):
        x=fixture('500000',SendMax={'currency':'USD'})
        self.assertIsNone(r.payment(x,r.TOKENS['BURN']))
        x=fixture('500000'); x['validated']=False
        self.assertIsNone(r.payment(x,r.TOKENS['BURN']))
    def test_activation_requires_creation_of_destination(self):
        x=fixture('1000000')
        x['meta']['AffectedNodes']=[{'CreatedNode':{'LedgerEntryType':'AccountRoot','NewFields':{'Account':B}}}]
        self.assertEqual(r.payment(x,r.TOKENS['BURN'])[2],'Activation')
    def test_distinct_issuer_and_exact_quantity(self):
        i,c=r.TOKENS['XRPyro']; x=fixture({'currency':c,'issuer':i,'value':'0.00000000939'})
        e=r.payment(x,(i,c)); self.assertEqual(r.edge('XRPyro',e)['amount'],'9.39E-9')
        self.assertIsNone(r.payment(x,(A,c)))
if __name__=='__main__':unittest.main()
