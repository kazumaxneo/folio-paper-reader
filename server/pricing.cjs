// USD per million tokens. Standard, short input without cache discounts.
// https://developers.openai.com/api/docs/pricing/
const folioRates=Object.freeze({
 'gpt-6.3-astra':[8,40],'gpt-6.2-sol':[2,10],'gpt-6.1-terra':[1,5],
 'gpt-6-luna':[.1,.5],'gpt-5.4-mini':[.75,4.5]
})
if(typeof module!=='undefined'&&module.exports)module.exports=folioRates
