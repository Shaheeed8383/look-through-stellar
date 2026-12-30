extern crate std;
use super::*;
use soroban_sdk::testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke};
use soroban_sdk::IntoVal;
use std::string::String;

const NAMES: [(Country, &str); 4] =
    [(Country::Nigeria, "NG"), (Country::India, "IN"), (Country::Turkey, "TR"), (Country::Brazil, "BR")];

fn bytes<const N: usize>(env: &Env, hex: &str) -> BytesN<N> {
    let mut out = [0u8; N];
    for (i, o) in out.iter_mut().enumerate() {
        *o = u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).unwrap();
    }
    BytesN::from_array(env, &out)
}

struct World {
    env: Env,
    app: LookThroughClient<'static>,
    cash: token::TokenClient<'static>,
    investor: Address,
    treasury: Address,
    reviewer: Address,
    data: serde_json::Value,
}

/// Real proofs made by scripts/fixtures.js, checked by the real curve functions.
fn world(example: &str) -> World {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000);
    let app = LookThroughClient::new(&env, &env.register(LookThrough, ()));
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let investor = Address::generate(&env);
    token::StellarAssetClient::new(&env, &asset).mint(&investor, &1_000);
    let who = || Address::generate(&env);
    let treasury = who();
    for i in 0..3 {
        app.add_company(&who(), &who(), &if i == 0 { treasury.clone() } else { who() });
    }
    let data: serde_json::Value = serde_json::from_str(include_str!("../fixtures/proofs.json")).unwrap();
    let reviewer = who();
    let w = World { cash: token::TokenClient::new(&env, &asset), env, app, investor, treasury, reviewer, data };
    for i in 1..=3 {
        w.sign(example, i);
    }
    w
}

impl World {
    fn sign(&self, example: &str, company: u32) {
        let c = &self.data[std::format!("{example}_TR")]["commitments"][company as usize - 1];
        let holders = if company == 1 { [2, 3, 0, 0, 0, 0] } else { [0; 6] };
        self.app.sign_register(&company, &bytes(&self.env, c.as_str().unwrap()), &Vec::from_array(&self.env, holders));
    }
    fn open(&self, country: Country) -> u32 {
        let id = self.app.open_case(&self.investor, &1, &country, &self.cash.address, &400, &10, &self.reviewer, &5_000);
        for c in 1..=3 {
            self.app.consent(&id, &c);
        }
        id
    }
    fn proof(&self, name: &str) -> (bool, Proof) {
        let f = &self.data[name];
        let s = |k: &str| -> String { f["proof"][k].as_str().unwrap().into() };
        (
            f["cleared"].as_bool().unwrap(),
            Proof { a: bytes(&self.env, &s("a")), b: bytes(&self.env, &s("b")), c: bytes(&self.env, &s("c")) },
        )
    }
    fn list(&self, ids: &[u32]) -> Vec<u32> {
        Vec::from_slice(&self.env, ids)
    }
    fn balances(&self) -> (i128, i128, i128) {
        (self.cash.balance(&self.investor), self.cash.balance(&self.app.address), self.cash.balance(&self.treasury))
    }
}

fn fails<T: core::fmt::Debug, E: core::fmt::Debug>(
    r: Result<Result<T, E>, Result<soroban_sdk::Error, soroban_sdk::InvokeError>>,
    e: Error,
) {
    match r {
        Err(Ok(got)) => assert_eq!(got, soroban_sdk::Error::from_contract_error(e as u32)),
        other => panic!("expected {e:?}, got {other:?}"),
    }
}

#[test]
fn hidden_owner_sends_the_money_back_in_every_country() {
    for (country, code) in NAMES {
        let w = world("hidden");
        let id = w.open(country);
        assert_eq!(w.balances(), (590, 410, 0));
        let (cleared, proof) = w.proof(&std::format!("hidden_{code}"));
        assert!(!cleared);
        w.app.settle(&id, &w.list(&[1, 2, 3]), &false, &proof);
        assert_eq!(w.balances(), (990, 0, 0));
        assert_eq!(w.app.case(&id).status, Status::Stopped);
        assert!(!w.app.is_clear(&id));
    }
}

#[test]
fn the_same_company_passes_in_turkey_and_brazil_but_not_in_nigeria_or_india() {
    for (country, code) in NAMES {
        let w = world("open");
        let id = w.open(country);
        let (cleared, proof) = w.proof(&std::format!("open_{code}"));
        assert_eq!(cleared, matches!(country, Country::Turkey | Country::Brazil));
        w.app.settle(&id, &w.list(&[1, 2, 3]), &cleared, &proof);
        assert_eq!(w.balances(), if cleared { (590, 0, 400) } else { (990, 0, 0) });
        assert_eq!(w.cash.balance(&w.reviewer), 10); // paid for a pass and for a stop
        assert_eq!(w.app.is_clear(&id), cleared);
    }
}

#[test]
fn a_proof_only_fits_its_own_question() {
    let w = world("open");
    let id = w.open(Country::Turkey);
    let all = w.list(&[1, 2, 3]);
    let (_, right) = w.proof("open_TR");
    fails(w.app.try_settle(&id, &all, &false, &right), Error::BadProof); // flipped answer
    for other in ["open_NG", "open_IN", "hidden_TR"] {
        let (_, p) = w.proof(other);
        fails(w.app.try_settle(&id, &all, &true, &p), Error::BadProof);
        fails(w.app.try_settle(&id, &all, &false, &p), Error::BadProof);
    }
    assert_eq!(w.balances(), (590, 410, 0));
    w.app.settle(&id, &all, &true, &right);
}

#[test]
fn no_company_can_be_left_out_or_slipped_in() {
    let w = world("open");
    let id = w.open(Country::Turkey);
    let (_, p) = w.proof("open_TR");
    let who = Address::generate(&w.env);
    let extra = w.app.add_company(&who, &who, &who);
    w.app.sign_register(&extra, &bytes(&w.env, &"01".repeat(32)), &w.list(&[0; 6]));
    w.app.consent(&id, &extra);
    for ids in [&[][..], &[1], &[1, 2], &[2, 1, 3], &[1, 2, 2], &[1, 2, 3, extra], &[1, 2, 3, 3, 3], &[2]] {
        fails(w.app.try_settle(&id, &w.list(ids), &true, &p), Error::BadCompanyList);
    }
    // Another order is allowed, but then the question is different and this proof does not fit.
    fails(w.app.try_settle(&id, &w.list(&[1, 3, 2]), &true, &p), Error::BadProof);
}

#[test]
fn every_company_must_agree_and_a_new_register_needs_a_new_yes() {
    let w = world("open");
    let id = w.app.open_case(&w.investor, &1, &Country::Turkey, &w.cash.address, &400, &0, &w.reviewer, &5_000);
    let (_, p) = w.proof("open_TR");
    let all = w.list(&[1, 2, 3]);
    w.app.consent(&id, &1);
    w.app.consent(&id, &2);
    fails(w.app.try_settle(&id, &all, &true, &p), Error::MissingConsent);
    w.app.consent(&id, &3);
    w.sign("open", 3);
    fails(w.app.try_settle(&id, &all, &true, &p), Error::RegisterChanged);
    w.app.consent(&id, &3);
    w.app.settle(&id, &all, &true, &p);
}

#[test]
fn a_pass_expires_when_any_register_changes() {
    let w = world("open");
    let id = w.open(Country::Turkey);
    let (_, p) = w.proof("open_TR");
    w.app.settle(&id, &w.list(&[1, 2, 3]), &true, &p);
    assert!(w.app.is_clear(&id));
    w.sign("open", 2);
    assert!(!w.app.is_clear(&id));
}

#[test]
fn money_comes_back_after_the_deadline_and_only_once() {
    let w = world("open");
    let id = w.open(Country::Turkey);
    fails(w.app.try_cancel(&id), Error::TooEarly);
    w.env.ledger().set_timestamp(5_000);
    fails(w.app.try_cancel(&id), Error::TooEarly);
    w.env.ledger().set_timestamp(5_001);
    w.app.cancel(&id);
    assert_eq!(w.balances(), (1_000, 0, 0));
    assert_eq!(w.cash.balance(&w.reviewer), 0);
    let (_, p) = w.proof("open_TR");
    fails(w.app.try_cancel(&id), Error::CaseClosed);
    fails(w.app.try_consent(&id, &1), Error::CaseClosed);
    fails(w.app.try_settle(&id, &w.list(&[1, 2, 3]), &true, &p), Error::CaseClosed);
}

#[test]
fn only_the_right_person_can_sign() {
    let w = world("open");
    let id = w.open(Country::Turkey);
    let stranger = Address::generate(&w.env);
    let c = bytes::<32>(&w.env, &"01".repeat(32));
    let holders = w.list(&[0; 6]);
    let sign = MockAuthInvoke {
        contract: &w.app.address,
        fn_name: "sign_register",
        args: (1u32, c.clone(), holders.clone()).into_val(&w.env),
        sub_invokes: &[],
    };
    w.env.mock_auths(&[MockAuth { address: &stranger, invoke: &sign }]);
    assert!(w.app.try_sign_register(&1, &c, &holders).is_err());
    assert!(w.app.try_consent(&id, &1).is_err());
    assert!(w.app.try_open_case(&w.investor, &1, &Country::Turkey, &w.cash.address, &1, &0, &w.reviewer, &5_000).is_err());
    let secretary = w.app.company(&1).secretary;
    w.env.mock_auths(&[MockAuth { address: &secretary, invoke: &sign }]);
    w.app.sign_register(&1, &c, &holders);
}

#[test]
fn bad_inputs_are_refused() {
    let w = world("open");
    let c = bytes::<32>(&w.env, &"01".repeat(32));
    fails(w.app.try_sign_register(&1, &c, &w.list(&[0; 5])), Error::BadRegister);
    fails(w.app.try_sign_register(&1, &c, &w.list(&[1, 0, 0, 0, 0, 0])), Error::BadRegister);
    fails(w.app.try_sign_register(&1, &c, &w.list(&[9, 0, 0, 0, 0, 0])), Error::NoSuchCompany);
    fails(w.app.try_sign_register(&1, &bytes(&w.env, &"00".repeat(32)), &w.list(&[0; 6])), Error::BadRegister);
    let open = |amount: i128, end: u64| {
        w.app.try_open_case(&w.investor, &1, &Country::Turkey, &w.cash.address, &amount, &0, &w.reviewer, &end)
    };
    fails(open(0, 5_000), Error::BadAmount);
    for fee in [-1, i128::MAX] {
        let r = w.app.try_open_case(&w.investor, &1, &Country::Turkey, &w.cash.address, &400, &fee, &w.reviewer, &5_000);
        fails(r, Error::BadAmount);
    }
    fails(open(1, 1_000), Error::BadDeadline);
    fails(open(1, 1_001 + 60 * 86_400), Error::BadDeadline);
}

#[test]
fn checking_a_proof_stays_cheap() {
    let w = world("open");
    let id = w.open(Country::Turkey);
    let (_, p) = w.proof("open_TR");
    w.app.settle(&id, &w.list(&[1, 2, 3]), &true, &p);
    let used = w.env.cost_estimate().budget().cpu_instruction_cost();
    std::println!("settle: {used} instructions (native estimate)");
    assert!(used < 100_000_000);
}

/// What scripts/testnet.js sends must be what the contract reads.
#[test]
fn arguments_from_javascript_are_understood() {
    use soroban_sdk::xdr::FromXdr;
    let w = world("open");
    let id = w.open(Country::Turkey);
    let args: serde_json::Value = serde_json::from_str(include_str!("../fixtures/args.json")).unwrap();
    let raw = |k: &str| {
        let hex = args[k].as_str().unwrap();
        let v: std::vec::Vec<u8> =
            (0..hex.len() / 2).map(|i| u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).unwrap()).collect();
        soroban_sdk::Bytes::from_slice(&w.env, &v)
    };
    let word = BytesN::<32>::from_xdr(&w.env, &raw("word")).unwrap();
    assert_eq!(word, w.app.company(&1).commitment);
    let list = Vec::<u32>::from_xdr(&w.env, &raw("list")).unwrap();
    w.app.settle(&id, &list, &true, &Proof::from_xdr(&w.env, &raw("proof")).unwrap());
    assert!(w.app.is_clear(&id));
}
