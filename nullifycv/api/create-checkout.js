'use strict';
const p=require('../lib/payments');
module.exports=async(req,res)=>{try{
 p.guard(req,res);p.secret();p.stripeSecret();
 const {plan,currency='eur',token,workflow_id}=req.body||{};
 if(!['single','annual'].includes(plan)||!p.checkoutCurrencies.includes(currency)||! /^[a-f0-9]{64}$/.test(token||'')||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(workflow_id||''))throw p.error('invalid_checkout');
 const offer=p.checkoutPrice(plan,currency);if(!offer.id)throw p.error('checkout_not_configured',503);
 const price=await p.stripe('prices/'+encodeURIComponent(offer.id));
 if(!p.matchesPrice(price,offer)||!price.active||price.tax_behavior!=='inclusive')throw p.error('price_configuration_mismatch',503);
 const currencyParam=currency==='eur'?'':'&currency='+currency;
 const body={mode:offer.mode,'line_items[0][price]':offer.id,'line_items[0][quantity]':'1',currency,'adaptive_pricing[enabled]':'false',success_url:p.origin()+'/success.html?session_id={CHECKOUT_SESSION_ID}'+currencyParam,cancel_url:p.origin()+'/?checkout=cancelled'+currencyParam,'metadata[ncv_token_hash]':p.hash(token),'metadata[ncv_workflow]':workflow_id,'automatic_tax[enabled]':'true','consent_collection[terms_of_service]':'required'};
 if(plan==='single')body.customer_creation='always';
 const session=await p.stripe('checkout/sessions',body,'ncv-'+p.hash(token+plan+currency));
 if(!session.url?.startsWith('https://checkout.stripe.com/'))throw p.error('invalid_checkout_destination',502);
 return res.status(200).json({url:session.url});
 }catch(e){return p.fail(res,e);}};
