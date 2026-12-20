import json
lines="""On the roads of Kazakhstan,|a morning drive can feel like freedom.
Then a warning light comes on.|You pull over safely.|The shop recommends a new turbo.|How do you know it's really needed?
Meet AutoBrief.|Upload your estimate,|describe the problem,|and get a second opinion|before you pay for repairs.
Explore the car in three dimensions.|Pull the assemblies apart|and see how the pieces fit together.
Switch from sedan to crossover to minivan.|Explore gasoline, hybrid,|and electric powertrains.
Tell the assistant what's happening.|Ask what to check|and what evidence to request from the shop.
It's a starting point for a conversation|with a mechanic.|A physical inspection still matters.
Buying a used car?|Enter the vehicle identification number|or upload a history report.
Check reported accidents|and compare damage zones with the estimate.|Records can be incomplete.
Review what the mechanic sees.|Hide personal details before sharing.
Pay the expert in Zcash.|Once confirmed, the full report|and attachments unlock.
Know your car better.|Check your next estimate with AutoBrief.""".splitlines()
s=open('captions.py').read()
s=s[:s.index('  words=')]+'''  pieces=lines.pop(0).split('|')
  assert ' '.join(pieces)==line
  start=0;p=0
  for s in pieces:
   p+=len(s)+1
'''+s[s.index('   end=p'):]
exec(s)
