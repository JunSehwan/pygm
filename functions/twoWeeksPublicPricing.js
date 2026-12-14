const {onRequest}=require('firebase-functions/v2/https');
const {POLICY_VERSION,PRICES}=require('./twoWeeksBillingPolicy');
function publicPricing() {
  return {source:'server_quote_v1',policyVersion:POLICY_VERSION,fee:PRICES.male.fee,
    maleDeposit:PRICES.male.deposit,femaleDeposit:PRICES.female.deposit};
}
function handlePublicPricing(request,response) {
  response.set('Cache-Control','no-store');
  return response.status(200).json(publicPricing());
}
module.exports={publicPricing,handlePublicPricing,getTwoWeeksPublicPricing:onRequest({region:'asia-northeast3',cors:true,maxInstances:3},handlePublicPricing)};
